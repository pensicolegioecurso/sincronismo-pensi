import { useEffect, useState, useMemo } from "react";
import { useAuth } from "../hooks/useAuth";
import { useChecksDoProfessor } from "../hooks/useChecksDoProfessor";
import { useCalendarData } from "../hooks/useCalendarData";
import { useCalendario } from "../hooks/useCalendario";
import { useMaterias } from "../hooks/useMaterias";
import { DISCIPLINAS_POR_ANO } from "../utils/disciplinas";
import { obterDataAtual } from "../config/dataAtual";
import { NOMES_MES } from "../utils/formatters";
import { salvarCheck, editarCheck, excluirCheck, gerarIdCheck } from "../services/firestoreChecks";
import {
  carregarConteudoDiaSincronismo,
  salvarConteudoDiaSincronismo,
  salvarConteudoSemanaSincronismo,
} from "../services/sincronismos";
import { obterCatalogoSincronismos } from "../services/sincronismos";
import Loading from "../components/Loading";
import CalendarHeader from "../components/calendar/CalendarHeader";
import CalendarError from "../components/calendar/CalendarError";
import CalendarGrid from "../components/calendar/CalendarGrid";
import CalendarDetailPanel from "../components/calendar/CalendarDetailPanel";
import CalendarTourDemo from "../components/calendar/CalendarTourDemo";
import { extrairSerieTurma, normalizarTurma, normalizarUnidade, segmentoAbrangeTurma } from "../utils/turmas";
import { obterAcessoMateriaNaTurma, professorPodeLecionarMateriaNaTurma } from "../utils/vinculosTurmaMateria";
import { segmentosIguais, useTurmasDoProfessor } from "../hooks/useTurmasDoProfessor";
import { confirmarAcao, informarUsuario } from "../components/ConfirmSheetProvider";
import { obterAnoLetivoAtual, obterValorPorAno } from "../utils/anoLetivo";

function normalizar(s) {
  return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim().replace(/\s+/g, " ");
}

function acharAba(abas, serieDaTurma, unidade) {
  if (!abas?.length) return null;
  const candidatos = [...new Set([
    serieDaTurma,
    extrairSerieTurma(serieDaTurma),
  ].map((valor) => String(valor || "").trim()).filter(Boolean))];
  const segmentosDaAba = (aba) => {
    if (typeof aba === "string") return [aba];
    return [...new Set([
      ...(Array.isArray(aba?.segmentos) ? aba.segmentos : []),
      aba?.segmento,
    ].map((valor) => String(valor || "").trim()).filter(Boolean))];
  };
  const disponiveisNaUnidade = abas.filter((aba) => {
    if (!aba || typeof aba !== "object" || !aba.syncId) return true;
    const unidadeNormalizada = normalizarUnidade(unidade);
    const explicitamentePermitida = (aba.unidades || []).some((item) => normalizarUnidade(item) === unidadeNormalizada);
    const excluida = (aba.unidadesExcluidas || []).some((item) => normalizarUnidade(item) === unidadeNormalizada);
    return !excluida && (aba.todasUnidades !== false || explicitamentePermitida);
  });
  const especificas = disponiveisNaUnidade.filter((aba) => aba?.syncId && aba.todasUnidades === false);
  const ordenadas = [...especificas, ...disponiveisNaUnidade.filter((aba) => !especificas.includes(aba))];
  const encontrada = ordenadas.find((aba) => segmentosDaAba(aba).some((segmento) =>
    candidatos.some((candidato) => segmentosIguais(segmento, candidato))
  )) || ordenadas.find((aba) => segmentosDaAba(aba).some((segmento) =>
    candidatos.some((candidato) => segmentoAbrangeTurma(segmento, candidato))
  ));
  return encontrada?.id || encontrada || null;
}

function parseData(periodo, ano) {
  const t = String(periodo || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  let m = t.match(/(\d{1,2})\s*[\/.-]\s*([a-z]{3})/);
  if (m) {
    const mes = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"].indexOf(m[2]);
    return mes < 0 ? null : new Date(ano, mes, parseInt(m[1], 10));
  }
  m = t.match(/(\d{1,2})\s*[\/.-]\s*(\d{1,2})/);
  if (m) {
    const mes = parseInt(m[2], 10) - 1;
    return mes < 0 || mes > 11 ? null : new Date(ano, mes, parseInt(m[1], 10));
  }
  return null;
}

function obterUnidadesUsuario(valor) {
  if (Array.isArray(valor)) return valor.map((item) => String(item).trim()).filter(Boolean);
  return String(valor || "").split(",").map((item) => item.trim()).filter(Boolean);
}

function dataLocalString(data) {
  if (!data) return null;
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, "0")}-${String(data.getDate()).padStart(2, "0")}`;
}

const chaveMateriaAno = (materia, ano) => JSON.stringify([String(ano), String(materia)]);
const ABAS_VAZIAS = [];

function CalendarLivePage({ disciplinaKey, ano, onBack, unidadePreSelecionada, turmaPreSelecionada, perfilAtivo, sincronismoId }) {
  const { user } = useAuth();
  const cargos = [...(Array.isArray(user?.cargos) ? user.cargos : []), user?.cargo].filter(Boolean).map((cargo) => String(cargo).toLowerCase());
  const perfilNormalizado = normalizar(perfilAtivo);
  const perfilProfessorAtivo = perfilNormalizado === "professor"
    || (!perfilNormalizado && cargos.includes("professor"));
  const podeEditarConteudo = !perfilProfessorAtivo
    && cargos.some((cargo) => ["admin", "administrador", "nucleo"].includes(normalizar(cargo)));
  const modoConferencia = perfilProfessorAtivo
    ? false
    : perfilNormalizado
      ? ["admin", "administrador", "nucleo", "regional"].includes(perfilNormalizado)
      : cargos.some((cargo) => ["admin", "administrador", "nucleo", "regional"].includes(normalizar(cargo)));
  const unidadesUsuario = useMemo(() => obterUnidadesUsuario(user?.unidade), [user?.unidade]);
  const turmasProfessorPorUnidade = useTurmasDoProfessor(user);
  const [disciplinaAtualKey, setDisciplinaAtualKey] = useState(disciplinaKey);
  const [anoAtual, setAnoAtual] = useState(String(ano));
  const { materias: materiasCadastradas = [] } = useMaterias({
    enabled: Boolean(user?.uid),
    anoLetivo: anoAtual,
  });
  const [unidadeSelecionada, setUnidadeSelecionada] = useState(unidadePreSelecionada || "");
  const [abasPorMateriaAno, setAbasPorMateriaAno] = useState({});
  const [abasCarregadas, setAbasCarregadas] = useState(false);
  const disc = useMemo(
    () => DISCIPLINAS_POR_ANO[anoAtual]?.[disciplinaAtualKey] || DISCIPLINAS_POR_ANO["2026"]?.[disciplinaAtualKey] || { nome: disciplinaAtualKey },
    [anoAtual, disciplinaAtualKey]
  );
  const { isDiaLetivo, erroCarregamento: erroCalendario } = useCalendario(true, unidadeSelecionada || unidadePreSelecionada);
  const { currentWeeks, currentAulas, currentCaps, currentSemanas, currentAulaIdx, currentModelo, fetchAbas, carregarAba, processar } = useCalendarData(user?.uid);

  const chaveMateriaAtiva = chaveMateriaAno(disciplinaAtualKey, anoAtual);
  const abas = abasPorMateriaAno[chaveMateriaAtiva] || ABAS_VAZIAS;
  const [serie, setSerie] = useState("");
  const [turmaSelecionada, setTurmaSelecionada] = useState("");
  const guiaSelecionada = abas.find((aba) => (aba.id || aba) === serie);
  const sincronismoIdGuia = typeof guiaSelecionada === "object" ? guiaSelecionada?.syncId : "";
  const guiaIdSelecionada = typeof guiaSelecionada === "object" ? guiaSelecionada?.guiaId : "";
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [mesIdx, setMesIdx] = useState(0);
  const [maxWeeks, setMaxWeeks] = useState(12);
  const [diaSelecionado, setDiaSelecionado] = useState(null);
  const dataSelecionada = diaSelecionado
    ? dataLocalString(currentWeeks[diaSelecionado.weekIdx]?.datas?.[diaSelecionado.diaIdx])
    : null;
  const [conteudoDia, setConteudoDia] = useState(null);
  const [carregandoConteudoDia, setCarregandoConteudoDia] = useState(false);
  const [salvandoConteudoDia, setSalvandoConteudoDia] = useState(false);
  const [erroConteudoDia, setErroConteudoDia] = useState("");
  const { checksSet, checksDocumentos, setChecksSet, carregandoChecks, sincronizarCheckLocal, removerCheckLocal } = useChecksDoProfessor(user?.uid, dataSelecionada, !modoConferencia && Boolean(dataSelecionada));
  const checksAtivos = useMemo(() => {
    const descartados = new Set();
    const documentos = checksDocumentos.filter((check) => {
      if (normalizar(check.disciplina) !== normalizar(disciplinaAtualKey)) return true;
      const acesso = obterAcessoMateriaNaTurma(user, disciplinaAtualKey, check.unidade, check.serie);
      const dataCheck = String(check.dataReal || "").slice(0, 10);
      const anteriorAoVinculo = Boolean(acesso.inicio && dataCheck && dataCheck < acesso.inicio);
      if (!acesso.permitido || anteriorAoVinculo) descartados.add(check.id);
      return acesso.permitido && !anteriorAoVinculo;
    });
    const set = new Set(checksSet);
    descartados.forEach((id) => set.delete(id));
    return { checksDocumentos: documentos, checksSet: set };
  }, [checksDocumentos, checksSet, disciplinaAtualKey, user]);

  useEffect(() => {
    let ativo = true;
    const anoLetivo = obterAnoLetivoAtual();
    const disciplinasDoAno = obterValorPorAno(
      user?.disciplinasPorAno,
      anoLetivo,
      user?.disciplinas || []
    );
    const materiasDoUsuario = new Set([
      ...(Array.isArray(disciplinasDoAno) ? disciplinasDoAno : String(disciplinasDoAno || "").split(",")),
      disciplinaKey,
    ].map((item) => String(item || "").trim()).filter(Boolean));
    const pares = new Map();
    const adicionarPar = (materia, anoMateria) => {
      if (!materia || !anoMateria) return;
      pares.set(chaveMateriaAno(materia, anoMateria), { materia, ano: String(anoMateria) });
    };

    adicionarPar(disciplinaKey, ano);
    for (const [anoConfigurado, materias] of Object.entries(DISCIPLINAS_POR_ANO)) {
      Object.keys(materias).forEach((materia) => {
        if (materiasDoUsuario.has(materia)) adicionarPar(materia, anoConfigurado);
      });
    }

    async function carregarAbasDoProfessor() {
      if (user?.uid && !modoConferencia) {
        try {
          const sincronismos = await obterCatalogoSincronismos();
          sincronismos.forEach((sincronismo) => {
            if (sincronismo.ativo !== false && materiasDoUsuario.has(String(sincronismo.materia || ""))) {
              adicionarPar(sincronismo.materia, sincronismo.ano);
            }
          });
        } catch (erroSincronismos) {
          console.error("Erro ao buscar matérias vinculadas aos sincronismos:", erroSincronismos);
        }
      }

      const resultados = await Promise.all([...pares.entries()].map(async ([chave, par]) => {
        const materiaDisc = DISCIPLINAS_POR_ANO[par.ano]?.[par.materia]
          || DISCIPLINAS_POR_ANO["2026"]?.[par.materia]
          || { nome: par.materia };
        try {
          const lista = await fetchAbas(materiaDisc, par.ano, par.materia, modoConferencia ? [] : unidadesUsuario, modoConferencia, sincronismoId);
          return [chave, lista || [], null];
        } catch (erro) {
          console.error(`Erro ao buscar guias de ${par.materia} (${par.ano}):`, erro);
          return [chave, [], erro];
        }
      }));

      if (!ativo) return;
      const mapaAbas = Object.fromEntries(resultados.map(([chave, lista]) => [chave, lista]));
      setAbasPorMateriaAno(mapaAbas);
      setAbasCarregadas(true);
      const erroMateriaAtual = resultados.find(([chave]) => chave === chaveMateriaAno(disciplinaKey, ano))?.[2];
      if (erroMateriaAtual) {
        setError(true);
        setLoading(false);
      } else if (!(mapaAbas[chaveMateriaAno(disciplinaKey, ano)] || []).length) {
        setLoading(false);
      } else {
        setError(false);
      }
    }

    setAbasCarregadas(false);
    setLoading(true);
    setError(false);
    carregarAbasDoProfessor();
    return () => { ativo = false; };
  }, [user, disciplinaKey, ano, fetchAbas, modoConferencia, unidadesUsuario, sincronismoId]);

  useEffect(() => {
    let ativo = true;
    if (!sincronismoIdGuia || !guiaIdSelecionada || !dataSelecionada) {
      setConteudoDia(null);
      setCarregandoConteudoDia(false);
      setErroConteudoDia("");
      return undefined;
    }

    setConteudoDia(null);
    setCarregandoConteudoDia(true);
    setErroConteudoDia("");
    carregarConteudoDiaSincronismo(sincronismoIdGuia, guiaIdSelecionada, dataSelecionada, user?.uid)
      .then((conteudo) => { if (ativo) setConteudoDia(conteudo); })
      .catch((erro) => {
        if (!ativo) return;
        console.error("Erro ao carregar conteúdo personalizado do dia:", erro);
        setErroConteudoDia("Não foi possível carregar as edições deste dia.");
      })
      .finally(() => { if (ativo) setCarregandoConteudoDia(false); });

    return () => { ativo = false; };
  }, [sincronismoIdGuia, guiaIdSelecionada, dataSelecionada, user?.uid]);

  const opcoesProfessor = useMemo(() => {
    if (!user || !Object.keys(abasPorMateriaAno).length) return [];
    const unidadesPermitidas = new Set(obterUnidadesUsuario(user.unidade).map(normalizarUnidade));
    const unidadesInativas = new Set((Array.isArray(user.unidadesInativas) ? user.unidadesInativas : []).map(normalizarUnidade));
    const grupos = new Map();
    Object.entries(turmasProfessorPorUnidade).forEach(([unidade, turmas]) => {
      const unidadeNormalizada = normalizarUnidade(unidade);
      if (unidadesPermitidas.size > 0 && !unidadesPermitidas.has(unidadeNormalizada)) return;
      if (unidadesInativas.has(unidadeNormalizada)) return;
      turmas.forEach((registroTurma) => {
        const nomeTurma = registroTurma.nome;
        const serieTurma = registroTurma.serie || extrairSerieTurma(nomeTurma) || nomeTurma;
        Object.entries(abasPorMateriaAno).forEach(([chave, abasMateria]) => {
          const [anoMateria, materia] = JSON.parse(chave);
          if (!modoConferencia && !professorPodeLecionarMateriaNaTurma(user, materia, unidade, nomeTurma)) return;
          const aba = acharAba(abasMateria, nomeTurma, unidade) || acharAba(abasMateria, registroTurma.serie, unidade);
          if (!aba) return;
          const chaveGrupo = `${unidadeNormalizada}::${normalizarTurma(nomeTurma)}`;
          if (!grupos.has(chaveGrupo)) grupos.set(chaveGrupo, []);
          grupos.get(chaveGrupo).push({
            unidade,
            turma: nomeTurma,
            serie: serieTurma,
            aba,
            disciplinaKey: materia,
            ano: anoMateria,
          });
        });
      });
    });
    return [...grupos.values()].flat();
  }, [user, abasPorMateriaAno, turmasProfessorPorUnidade, modoConferencia]);

  const materiasProfessor = useMemo(() => {
    const nomesDoCatalogo = new Map();
    materiasCadastradas.forEach((materia) => {
      if (materia.nome) {
        if (materia.key) nomesDoCatalogo.set(String(materia.key), materia.nome);
        if (materia.id) nomesDoCatalogo.set(String(materia.id), materia.nome);
      }
    });
    const materias = new Map();
    opcoesProfessor.forEach((opcao) => {
      const id = chaveMateriaAno(opcao.disciplinaKey, opcao.ano);
      if (materias.has(id)) return;
      const materia = DISCIPLINAS_POR_ANO[opcao.ano]?.[opcao.disciplinaKey];
      materias.set(id, {
        id,
        key: opcao.disciplinaKey,
        ano: opcao.ano,
        nome: nomesDoCatalogo.get(opcao.disciplinaKey) || materia?.nome || opcao.disciplinaKey,
      });
    });
    return [...materias.values()].sort((a, b) =>
      a.nome.localeCompare(b.nome, "pt-BR") || Number(a.ano) - Number(b.ano)
    );
  }, [opcoesProfessor, materiasCadastradas]);
  const materiaSelecionada = chaveMateriaAno(disciplinaAtualKey, anoAtual);
  const opcoesDaMateria = useMemo(() => opcoesProfessor.filter((opcao) =>
    opcao.disciplinaKey === disciplinaAtualKey && opcao.ano === anoAtual
  ), [opcoesProfessor, disciplinaAtualKey, anoAtual]);
  const unidadesProfessor = useMemo(() => [...new Map(opcoesDaMateria.map((opcao) => [
    normalizarUnidade(opcao.unidade),
    opcao.unidade,
  ])).values()], [opcoesDaMateria]);
  const opcoesDaUnidade = useMemo(() => opcoesDaMateria.filter((opcao) =>
    !unidadeSelecionada || normalizarUnidade(opcao.unidade) === normalizarUnidade(unidadeSelecionada)
  ), [opcoesDaMateria, unidadeSelecionada]);

  const trocarMateria = (idMateria) => {
    const materia = materiasProfessor.find((opcao) => opcao.id === idMateria);
    if (!materia) return;
    const opcoesNovaMateria = opcoesProfessor.filter((opcao) =>
      opcao.disciplinaKey === materia.key && opcao.ano === materia.ano
    );
    const proximaOpcao = opcoesNovaMateria.find((opcao) =>
      normalizarUnidade(opcao.unidade) === normalizarUnidade(unidadeSelecionada)
      && normalizarTurma(opcao.turma) === normalizarTurma(turmaSelecionada)
    ) || opcoesNovaMateria[0];
    if (!proximaOpcao) return;

    setDisciplinaAtualKey(materia.key);
    setAnoAtual(materia.ano);
    setUnidadeSelecionada(proximaOpcao.unidade);
    setTurmaSelecionada(proximaOpcao.turma);
    setSerie(proximaOpcao.aba || "");
    setDiaSelecionado(null);
    setMesIdx(0);
    processar([]);
    setLoading(Boolean(proximaOpcao.aba));
    setError(false);
  };

  const trocarUnidade = (novaUnidade) => {
    const opcoesNovaUnidade = opcoesDaMateria.filter((opcao) => normalizarUnidade(opcao.unidade) === normalizarUnidade(novaUnidade));
    const turmaAtual = opcoesNovaUnidade.find((opcao) =>
      normalizarTurma(opcao.turma) === normalizarTurma(turmaSelecionada) && opcao.aba
    );
    const proximaOpcao = turmaAtual || opcoesNovaUnidade.find((opcao) => opcao.aba) || opcoesNovaUnidade[0];
    setUnidadeSelecionada(novaUnidade);
    setTurmaSelecionada(proximaOpcao?.turma || "");
    setSerie(proximaOpcao?.aba || "");
    setDiaSelecionado(null);
    setMesIdx(0);
    processar([]);
    setLoading(Boolean(proximaOpcao?.aba));
    setError(false);
  };

  const trocarTurma = (turma) => {
    const proximaOpcao = opcoesDaUnidade.find((opcao) => normalizarTurma(opcao.turma) === normalizarTurma(turma));
    setTurmaSelecionada(turma);
    if (!proximaOpcao) {
      setLoading(false);
      return;
    }
    const mesmoConteudo =
      proximaOpcao.disciplinaKey === disciplinaAtualKey &&
      proximaOpcao.ano === anoAtual &&
      (proximaOpcao.aba || "") === serie;
    setDisciplinaAtualKey(proximaOpcao.disciplinaKey);
    setAnoAtual(proximaOpcao.ano);
    setSerie(proximaOpcao.aba || "");
    setDiaSelecionado(null);
    setMesIdx(0);
    if (!mesmoConteudo) processar([]);
    setLoading(Boolean(proximaOpcao.aba) && !mesmoConteudo);
    setError(false);
  };

  useEffect(() => {
    if (!unidadesProfessor.length) return;
    const unidadeInicial = unidadesProfessor.find((unidade) => normalizarUnidade(unidade) === normalizarUnidade(unidadePreSelecionada)) || unidadesProfessor[0];
    setUnidadeSelecionada((atual) => unidadesProfessor.some((unidade) => normalizarUnidade(unidade) === normalizarUnidade(atual)) ? atual : unidadeInicial);
  }, [unidadesProfessor, unidadePreSelecionada]);

  useEffect(() => {
    if (!abasCarregadas) return;
    if (!user) {
      if (!abas.length) { setLoading(false); return; }
      setTurmaSelecionada("");
      setSerie((atual) => abas.some((aba) => (aba.id || aba) === atual) ? atual : (abas[0].id || abas[0]));
      return;
    }
    if (modoConferencia) {
      if (!abas.length) { setLoading(false); return; }
      setTurmaSelecionada("");
      const abaDaTurma = turmaPreSelecionada
        ? acharAba(abas, turmaPreSelecionada, unidadePreSelecionada)
        : null;
      setSerie((atual) => abaDaTurma || (abas.some((aba) => (aba.id || aba) === atual) ? atual : (abas[0].id || abas[0])));
      return;
    }
    if (!abas.length && !opcoesDaMateria.length) {
      setLoading(false);
      return;
    }
    const opcaoAtual = opcoesDaUnidade.find((opcao) => normalizarTurma(opcao.turma) === normalizarTurma(turmaSelecionada));
    if (opcaoAtual) {
      if (opcaoAtual.disciplinaKey !== disciplinaAtualKey) setDisciplinaAtualKey(opcaoAtual.disciplinaKey);
      if (opcaoAtual.ano !== anoAtual) setAnoAtual(opcaoAtual.ano);
      if ((opcaoAtual.aba || "") !== serie) setSerie(opcaoAtual.aba || "");
      return;
    }
    if (turmaPreSelecionada && !turmaSelecionada) {
      const opcao = opcoesDaMateria.find((o) => normalizarTurma(o.turma) === normalizarTurma(turmaPreSelecionada) && normalizarUnidade(o.unidade) === normalizarUnidade(unidadePreSelecionada));
      if (opcao) {
        setTurmaSelecionada(opcao.turma);
        setSerie(opcao.aba || "");
        return;
      }
    }
    if (opcoesDaUnidade.length > 0) {
      const primeira = opcoesDaUnidade.find((opcao) => opcao.aba) || opcoesDaUnidade[0];
      setDisciplinaAtualKey(primeira.disciplinaKey);
      setAnoAtual(primeira.ano);
      setTurmaSelecionada(primeira.turma);
      setSerie(primeira.aba || "");
      return;
    }
    setTurmaSelecionada(""); setSerie(""); setLoading(false);
  }, [abas, abasCarregadas, opcoesProfessor, opcoesDaMateria, opcoesDaUnidade, turmaSelecionada, serie, disciplinaAtualKey, anoAtual, turmaPreSelecionada, unidadePreSelecionada, modoConferencia, user]);

  useEffect(() => {
    if (error) return;
    if (!serie || !disc || !abasCarregadas) {
      processar([]);
      if (abasCarregadas) setLoading(false);
      return;
    }
    let ativo = true;
    setLoading(true); setDiaSelecionado(null); setMaxWeeks(12);
    const unidadesParaCarregar = modoConferencia
      ? unidadeSelecionada ? [unidadeSelecionada] : []
      : unidadeSelecionada ? [unidadeSelecionada] : unidadesUsuario;
    carregarAba(anoAtual, disciplinaAtualKey, serie, disc, unidadesParaCarregar)
      .then((rows) => {
        if (!ativo) return;
        if (!rows) throw new Error("Sem dados");
        processar(rows);
      })
      .catch((err) => {
        if (!ativo) return;
        console.error("Erro ao carregar aba:", err);
        setError(true); processar([]);
      })
      .finally(() => { if (ativo) setLoading(false); });
    return () => { ativo = false; };
  }, [serie, anoAtual, disciplinaAtualKey, disc, carregarAba, processar, error, modoConferencia, unidadesUsuario, unidadeSelecionada, abasCarregadas]);

  const meses = useMemo(() => {
    if (!currentWeeks.length) return [{ y: 0, m: -1, rotulo: "Todas" }];
    const set = new Map();
    let anoRef = parseInt(anoAtual, 10);
    let ant = null;
    currentWeeks.forEach((w) => {
      const d = parseData(w.periodo, anoRef);
      if (d && ant && d < ant) anoRef++;
      if (d) ant = d;
      w.datas = d ? [0, 1, 2, 3, 4, 5].map((k) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + k)) : null;
    });
    currentWeeks.forEach((w) => {
      if (!w.datas) return;
      w.datas.slice(0, 5).forEach((d) => {
        const k = d.getFullYear() * 12 + d.getMonth();
        if (!set.has(k)) set.set(k, { y: d.getFullYear(), m: d.getMonth() });
      });
    });
    if (!set.size) return [{ y: 0, m: -1, rotulo: "Todas" }];
    return [...set.values()].sort((a, b) => a.y * 12 + a.m - (b.y * 12 + b.m)).map((v) => ({ ...v, rotulo: NOMES_MES[v.m] }));
  }, [currentWeeks, anoAtual]);

  useEffect(() => {
    if (currentWeeks.length > 0 && meses.length > 0) {
      const hoje = obterDataAtual();
      const idxHoje = meses.findIndex((m) => m.y === hoje.getFullYear() && m.m === hoje.getMonth());
      setMesIdx((atual) => idxHoje !== -1 ? idxHoje : Math.min(atual, meses.length - 1));
    }
  }, [currentWeeks, meses]);

  const opcaoSelecionada = useMemo(() => {
    return opcoesDaUnidade.find((o) =>
      normalizarTurma(o.turma) === normalizarTurma(turmaSelecionada)
      && o.disciplinaKey === disciplinaAtualKey
      && o.ano === anoAtual
    ) || opcoesDaUnidade.find((o) => normalizarTurma(o.turma) === normalizarTurma(turmaSelecionada)) || null;
  }, [opcoesDaUnidade, turmaSelecionada, disciplinaAtualKey, anoAtual]);

  const unidadeAtiva = modoConferencia ? (unidadePreSelecionada || "") : (unidadeSelecionada || opcaoSelecionada?.unidade || "");
  const listaTurmasParaCheck = useMemo(() => {
    return Object.entries(turmasProfessorPorUnidade).flatMap(([unidade, turmas]) =>
      turmas.map((registroTurma) => ({
        unidade,
        turma: registroTurma.nome,
        serie: registroTurma.serie || extrairSerieTurma(registroTurma.nome) || registroTurma.nome,
      })).filter((registroTurma) => modoConferencia || professorPodeLecionarMateriaNaTurma(
        user,
        disciplinaAtualKey,
        unidade,
        registroTurma.turma
      ))
    );
  }, [turmasProfessorPorUnidade, user, disciplinaAtualKey, modoConferencia]);
  const obterAlvosCheck = (dataReal) => listaTurmasParaCheck.map((opcao) => {
    const data = new Date(`${dataReal}T12:00:00`);
    const diaValido = typeof isDiaLetivo === "function" ? isDiaLetivo(data, opcao.turma, opcao.serie || opcao.turma, opcao.unidade) : true;
    const acesso = obterAcessoMateriaNaTurma(user, disciplinaAtualKey, opcao.unidade, opcao.turma);
    const anteriorAoVinculo = Boolean(acesso.inicio && dataReal && dataReal < acesso.inicio);
    const id = `${normalizarUnidade(opcao.unidade)}::${normalizarTurma(opcao.turma)}`;
    const motivo = anteriorAoVinculo
      ? `Você passou a lecionar esta matéria nesta turma em ${acesso.inicio.split("-").reverse().join("/")}.`
      : diaValido ? "" : "Exceção ou dia não letivo para esta turma/unidade.";
    return { id, turma: opcao.turma, unidade: opcao.unidade, disponivel: diaValido && !anteriorAoVinculo, motivo };
  });

  const nomeParaOProperty = turmaSelecionada || (opcaoSelecionada ? opcaoSelecionada.turma : (guiaSelecionada?.rotulo || serie));
  const diaAlvoSelecionado = diaSelecionado ? currentWeeks[diaSelecionado.weekIdx]?.datas?.[diaSelecionado.diaIdx] : null;
  const dataAlvoSelecionada = diaAlvoSelecionado ? `${diaAlvoSelecionado.getFullYear()}-${String(diaAlvoSelecionado.getMonth() + 1).padStart(2, "0")}-${String(diaAlvoSelecionado.getDate()).padStart(2, "0")}` : "";
  const alvosCheckSelecionados = obterAlvosCheck(dataAlvoSelecionada);
  const tituloDiaOverride = typeof conteudoDia?.titulo === "string" ? conteudoDia.titulo : null;
  const podeEditarConteudoDia = podeEditarConteudo && Boolean(sincronismoIdGuia && guiaIdSelecionada);

  async function handleCheck({ semanaIdx, diaNome, aulaIndex, tipo, aplicacoes }) {
    if (!user) return;
    if (carregandoChecks) {
      informarUsuario("Aguarde a leitura inicial dos registros antes de marcar esta aula.");
      return;
    }
    const alvosPermitidos = obterAlvosCheck(semanaIdx).filter((alvo) => {
      const id = gerarIdCheck({ disciplina: disciplinaAtualKey, serie: alvo.turma, unidade: alvo.unidade, semanaIdx, diaNome, aulaIndex });
      const legado = gerarIdCheck({ disciplina: disciplinaAtualKey, serie: alvo.turma, semanaIdx, diaNome, aulaIndex });
      return alvo.disponivel && !checksAtivos.checksSet?.has(id) && !checksAtivos.checksSet?.has(legado)
        && !checksAtivos.checksDocumentos.some((check) => check.id === id || check.id === legado);
    });
    const aplicacoesValidas = (aplicacoes || []).filter((item) => alvosPermitidos.some((alvo) => normalizarTurma(alvo.turma) === normalizarTurma(item.turma) && normalizarUnidade(alvo.unidade) === normalizarUnidade(item.unidade)));
    if (!aplicacoesValidas.length) { informarUsuario("Nenhuma turma selecionada está disponível para registrar."); return; }
    const payload = { uid: user.uid, email: user.email, disciplina: disciplinaAtualKey, serie, semanaIdx, diaNome, aulaIndex, tipo, aplicacoes: aplicacoesValidas };
    const chavesNovas = aplicacoesValidas.map((alvo) => gerarIdCheck({ disciplina: disciplinaAtualKey, serie: alvo.turma, unidade: alvo.unidade, semanaIdx, diaNome, aulaIndex }));
    setChecksSet((prev) => new Set([...prev, ...chavesNovas]));
    try {
      const checksNovos = await salvarCheck(payload);
      checksNovos.forEach(sincronizarCheckLocal);
    } catch (err) {
      console.error("Erro ao salvar check:", err);
      setChecksSet((prev) => { const novo = new Set(prev); chavesNovas.forEach((chave) => novo.delete(chave)); return novo; });
      informarUsuario("Não foi possível registrar o check. Tente novamente.", "Falha ao registrar");
    }
  }

  async function handleEditarCheck(check, texto) {
    try {
      const atualizado = await editarCheck(user.uid, check, texto);
      sincronizarCheckLocal(atualizado);
      return true;
    } catch (err) {
      console.error("Erro ao editar check:", err);
      await informarUsuario("Não foi possível editar o registro. Tente novamente.", "Falha ao editar");
      return false;
    }
  }

  async function handleSalvarConteudoDia(conteudo, alcance = "dia", datasSemana = []) {
    if (!podeEditarConteudoDia || !dataSelecionada) return false;
    setSalvandoConteudoDia(true);
    setErroConteudoDia("");
    try {
      const salvo = alcance === "semana"
        ? await salvarConteudoSemanaSincronismo(
          sincronismoIdGuia,
          guiaIdSelecionada,
          datasSemana,
          conteudo,
          user?.uid
        )
        : await salvarConteudoDiaSincronismo(
          sincronismoIdGuia,
          guiaIdSelecionada,
          dataSelecionada,
          conteudo,
          user?.uid
        );
      setConteudoDia(salvo);
      return true;
    } catch (erro) {
      console.error("Erro ao salvar conteúdo personalizado do dia:", erro);
      setErroConteudoDia(erro.message || "Não foi possível salvar as edições deste dia.");
      return false;
    } finally {
      setSalvandoConteudoDia(false);
    }
  }

  async function handleExcluirCheck(check) {
    const confirmado = await confirmarAcao({
      title: "Excluir registro?",
      message: `O registro de ${check.serie} em ${check.unidade || "sua unidade"} será removido permanentemente.`,
      confirmLabel: "Excluir",
      danger: true,
    });
    if (!confirmado) return false;
    try {
      await excluirCheck(user.uid, check);
      removerCheckLocal(check.id);
      return true;
    } catch (err) {
      console.error("Erro ao excluir check:", err);
      await informarUsuario("Não foi possível excluir o registro. Tente novamente.", "Falha ao excluir");
      return false;
    }
  }

  if (error) return <CalendarError onBack={onBack} />;

  const semSegmentoDisponivel = Boolean(user && !modoConferencia && opcoesDaMateria.length === 0 && abas.length > 0);
  const isReady = !loading && (currentWeeks.length > 0 || semSegmentoDisponivel || modoConferencia || Boolean(user && opcoesDaMateria.length > 0) || (abasCarregadas && !abas.length) || !user);

  const mostrarSeletor = (() => {
    if (modoConferencia) return abas.length > 0;
    if (!user) return abas.length > 1;
    return opcoesDaUnidade.length > 1;
  })();

  const unicaOpcao = opcoesDaUnidade.length === 1 ? opcoesDaUnidade[0] : null;
  const mesSelecionado = meses[mesIdx] || meses[0];

  return (
    <div className="min-h-screen bg-[#F1F2F4] flex flex-col font-sans relative overflow-hidden">
      {!isReady && <Loading texto="Carregando calendário..." />}

      <div className={isReady ? "block" : "opacity-0 pointer-events-none"}>
        <CalendarHeader
          onBack={onBack}
          mesIdx={mesIdx}
          setMesIdx={setMesIdx}
          meses={meses}
          user={user}
          abas={abas}
          opcoesProfessor={opcoesDaMateria}
          opcoesDaUnidade={opcoesDaUnidade}
          unidadesProfessor={unidadesProfessor}
          materiasProfessor={materiasProfessor}
          materiaSelecionada={materiaSelecionada}
          onMateriaChange={trocarMateria}
          unidadeSelecionada={unidadeSelecionada}
          setUnidadeSelecionada={setUnidadeSelecionada}
          onUnidadeChange={trocarUnidade}
          turmaSelecionada={turmaSelecionada}
          setTurmaSelecionada={setTurmaSelecionada}
          onTurmaChange={trocarTurma}
          serie={serie}
          setSerie={setSerie}
          mostrarSeletor={mostrarSeletor}
          turmaPreSelecionada={turmaPreSelecionada}
          unicaOpcao={unicaOpcao}
          modoConferencia={modoConferencia}
        />

        {erroCalendario && <div role="status" className="mx-6 mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm font-semibold text-amber-900">Não foi possível carregar os calendários do Firestore. Verifique se as regras de calendários foram publicadas no Firebase.</div>}

        {user && opcoesDaMateria.length === 0 && !modoConferencia && abas.length > 0 && <div className="mx-auto mt-6 max-w-3xl rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm font-semibold text-amber-900">Nenhum segmento desta planilha corresponde às suas turmas ativas. O calendário não carregará outra guia por engano.</div>}
        {abasCarregadas && !abas.length && !loading && <div role="status" className="mx-auto mt-6 max-w-3xl rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm font-semibold text-amber-900">Não foi encontrada uma guia de calendário para esta matéria e ano. Confira se o sincronismo está ativo e se a guia está vinculada ao segmento da turma.</div>}
        {!currentWeeks.length && !loading && abas.length > 0 && (modoConferencia
          ? <div className="mx-auto mt-6 max-w-3xl rounded-2xl border border-gray-200 bg-white p-5 text-sm font-semibold text-gray-600">Selecione uma guia para conferir os dados do calendário.</div>
          : user && !opcaoSelecionada?.aba
            ? <div className="mx-auto mt-6 max-w-3xl rounded-2xl border border-gray-200 bg-white p-5 text-sm font-semibold text-gray-600">Sua turma está cadastrada, mas não há uma guia de calendário correspondente a ela nesta matéria.</div>
            : user && opcoesDaMateria.length > 0 && <div className="mx-auto mt-6 max-w-3xl rounded-2xl border border-gray-200 bg-white p-5 text-sm font-semibold text-gray-600">Esta guia não contém semanas de calendário reconhecidas.</div>)}

        <div className="flex-1 grid lg:grid-cols-[1.3fr_1fr] gap-8 max-w-[1400px] mx-auto p-6 pt-15 w-full items-start relative z-10">
          
          <div className="flex flex-col gap-6">
            <div className="flex flex-col items-start pb-2">
              <h1 className="text-[40px] sm:text-[56px] font-black tracking-[-0.04em] leading-[0.9] text-[#111111] uppercase transform -rotate-1">
                Calendário
              </h1>
              <h2 className="text-[40px] sm:text-[56px] font-black tracking-[-0.04em] leading-[0.9] uppercase transform rotate-1 mt-2 ml-2">
                <span className="bg-pensi-yellow px-3 py-1 inline-block text-[#111111]">
                  Escolar.
                </span>
              </h2>
            </div>

            <div className="bg-white rounded-[32px] border border-gray-100 shadow-sm p-6">
              <CalendarGrid
                weeks={currentWeeks}
                mesSelecionado={mesSelecionado}
                diaSelecionado={diaSelecionado}
                onDayClick={(weekIdx, diaIdx) => setDiaSelecionado({ weekIdx, diaIdx })}
                isDiaLetivo={isDiaLetivo}
                turmaSelecionada={turmaSelecionada || nomeParaOProperty}
                serie={serie}
                unidadeSelecionada={unidadeAtiva}
                maxWeeks={maxWeeks}
                onLoadMore={() => setMaxWeeks((atual) => atual + 12)}
                tituloDiaEditado={tituloDiaOverride}
              />
            </div>
          </div>

          <aside className="sticky top-28 max-h-[calc(100vh-8rem)] overflow-y-auto">
            <CalendarDetailPanel
              semData={diaSelecionado ? currentWeeks[diaSelecionado.weekIdx] : null}
              diaIdx={diaSelecionado?.diaIdx}
              weekIdx={diaSelecionado?.weekIdx}
              currentModelo={currentModelo}
              currentAulas={currentAulas || {}}
              currentCaps={currentCaps || {}}
              currentSemanas={currentSemanas || {}}
              currentAulaIdx={currentAulaIdx || {}}
              checksSet={checksAtivos.checksSet || new Set()}
              checksDocumentos={checksAtivos.checksDocumentos || []}
              onCheck={handleCheck}
              onEditarCheck={handleEditarCheck}
              onExcluirCheck={handleExcluirCheck}
              disciplinaAtualKey={disciplinaAtualKey}
              currentSheetName={nomeParaOProperty}
              unidadeSelecionada={unidadeAtiva}
              isDiaLetivo={isDiaLetivo}
              turmaSelecionada={turmaSelecionada || nomeParaOProperty}
              serie={serie}
              alvosCheck={alvosCheckSelecionados}
              podeRegistrarChecks={Boolean(user && perfilProfessorAtivo && opcaoSelecionada?.aba)}
              podeEditarConteudoDia={podeEditarConteudoDia}
              conteudoDia={conteudoDia}
              carregandoConteudoDia={carregandoConteudoDia}
              salvandoConteudoDia={salvandoConteudoDia}
              erroConteudoDia={erroConteudoDia}
              onSalvarConteudoDia={handleSalvarConteudoDia}
            />
          </aside>
        </div>
      </div>
    </div>
  );
}

export default function CalendarPage({ tourDemo = false, onTourInteraction, ...props }) {
  if (tourDemo) {
    return (
      <CalendarTourDemo
        onBack={props.onBack}
        onTourInteraction={onTourInteraction}
      />
    );
  }
  return <CalendarLivePage {...props} />;
}
