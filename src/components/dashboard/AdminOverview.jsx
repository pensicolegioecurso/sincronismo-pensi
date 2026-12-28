import { useState, useEffect, useMemo, useRef } from "react";
import { collection, query, where } from "firebase/firestore";
import { db } from "../../services/firebase";
import { getCachedData } from "../../services/cache/cacheService";
import { subscribeCachedQuery } from "../../services/cache/cacheSync";
import { extrairSerieTurma, normalizarTurma, parseTurmasPorUnidade } from "../../utils/turmas";
import { obterTurmasAtivas } from "../../utils/turmasAtivas";
import { calcularResumoPorTurma } from "../../utils/classDaySummary";
import { obterInicioVinculoTurma } from "../../utils/vinculosTurmaMateria";
import { obterDataAtual, obterLimiteDePendencias } from "../../config/dataAtual";
import { ChevronLeft, ChevronRight, Filter, Download, Info, ChevronDown } from "lucide-react";
import { agruparUnidades, extrairUnidades, unidadeDentroDoEscopo } from "../../utils/unidades";
import { obterAnoLetivoAtual, obterValorPorAno } from "../../utils/anoLetivo";

import { ChatModal } from "../../features/chat/components/ChatModal";
import { useChatModal } from "../../features/chat/hooks/useChatModal";

import OverviewReportsModal from "./overview/OverviewReportsModal";
import OverviewUnits from "./overview/OverviewUnits";
import UnitDetailsModal from "./overview/UnitDetailsModal";
import OverviewTeacherRanking from "./overview/OverviewTeacherRanking";

// --- FUNÇÕES AUXILIARES (Mantidas integralmente) ---

function normalizarTexto(valor) {
  return String(valor || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
}

function dataLocalString(data) {
  const ano = data.getFullYear();
  const mes = String(data.getMonth() + 1).padStart(2, "0");
  const dia = String(data.getDate()).padStart(2, "0");
  return `${ano}-${mes}-${dia}`;
}

function converterData(valor) {
  if (!valor) return null;
  if (valor?.toDate) {
    const data = valor.toDate();
    data.setHours(0, 0, 0, 0);
    return data;
  }
  if (valor instanceof Date) {
    const data = new Date(valor);
    data.setHours(0, 0, 0, 0);
    return data;
  }
  if (typeof valor === "string" && /^\d{4}-\d{2}-\d{2}$/.test(valor)) {
    const [ano, mes, dia] = valor.split("-").map(Number);
    return new Date(ano, mes - 1, dia);
  }
  const data = new Date(valor);
  if (Number.isNaN(data.getTime())) return null;
  data.setHours(0, 0, 0, 0);
  return data;
}

function gerarDiasUteis(dataInicio, dataFim) {
  const dias = [];
  const atual = new Date(dataInicio);
  const fim = new Date(dataFim);
  atual.setHours(12, 0, 0, 0);
  fim.setHours(12, 0, 0, 0);
  while (atual <= fim) {
    const diaSemana = atual.getDay();
    if (diaSemana !== 0 && diaSemana !== 6) {
      dias.push(dataLocalString(atual));
    }
    atual.setDate(atual.getDate() + 1);
  }
  return dias;
}

function formatarData(data) {
  if (!data) return "";
  const [ano, mes, dia] = data.split("-");
  return `${dia}/${mes}/${ano}`;
}

function mesmaUnidade(a, b) {
  const primeira = normalizarTexto(a);
  const segunda = normalizarTexto(b);
  return Boolean(primeira && segunda && primeira === segunda);
}

function obterUnidadesDoCampo(valor) {
  return extrairUnidades(valor);
}

function unidadeEstaNoEscopo(unidade, escopo = []) {
  return unidadeDentroDoEscopo(unidade, escopo);
}

function usuarioPossuiUnidade(usuario, unidade) {
  return obterUnidadesDoCampo(usuario?.unidade).some((item) =>
    mesmaUnidade(item, unidade)
  );
}

function obterRegionalDaLista(unidade, regionais) {
  const regionalEncontrada = regionais.find((regional) =>
    (regional.unidadesComando || []).some((uni) =>
      mesmaUnidade(uni, unidade)
    )
  );
  return regionalEncontrada?.nome || "Não atribuído";
}

function checkEhJustificado(check) {
  return normalizarTexto(check?.tipo) === "justificativa"
    ? normalizarTexto(check?.decisaoJustificativa) === "aprovada"
    : normalizarTexto(check?.status) === "justificado";
}

function checkEstaPendente(check) {
  return normalizarTexto(check?.status) === "pendente"
    || (normalizarTexto(check?.tipo) === "justificativa" && normalizarTexto(check?.decisaoJustificativa) !== "aprovada");
}

function checkEhConcluido(check) {
  if (normalizarTexto(check?.tipo) === "justificativa") return false;
  return [
    "concluido",
    "concluida",
    "realizado",
    "realizada",
    "feito",
    "feita",
  ].includes(normalizarTexto(check?.status));
}

function checkFoiCancelado(check) {
  return ["cancelado", "cancelada"].includes(
    normalizarTexto(check?.status)
  );
}

function obterDataInicioCadastro(professor) {
  if (!professor?.criadoEm) return "1970-01-01";
  return dataLocalString(professor.criadoEm);
}

function excecaoAbrangeUnidade(excecao, unidade) {
  if (!excecao?.unidade) return true;
  return mesmaUnidade(excecao.unidade, unidade);
}

function excecaoAbrangeDia(excecao, dia) {
  const inicio = converterData(excecao?.dataInicio);
  const fim = converterData(excecao?.dataFim) || inicio;
  if (!inicio || !fim) return false;
  return dia >= dataLocalString(inicio) && dia <= dataLocalString(fim);
}

const meses = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"
];

// --- COMPONENTE PRINCIPAL ---

export default function AdminOverview({
  unidadeFoco,
  unidadesEscopo,
  nomeUsuario,
  cargoUsuario,
  currentUser,
  onBack,
  onProfileOpen,
  onDirects,
  onAssistant,
  solicitacoesVinculo,
  atalhosInicio = [],
  atalhosPessoa = [],
  atalhosEntidade = [],
  onNavigate,
  onFamily,
  onDownloadPDF,
  reportRequestPending = false,
  onReportRequestHandled,
  onReportDataChange,
}) {
  const [mostrarRelatorios, setMostrarRelatorios] = useState(false);
  const [formatoInicialRelatorio, setFormatoInicialRelatorio] = useState("excel");
  const chat = useChatModal();

  // Estados de Filtro
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const filterRef = useRef(null);
  const [filtroRegional, setFiltroRegional] = useState([]);
  const [filtroUnidade, setFiltroUnidade] = useState([]);
  const [filtroPeriodo, setFiltroPeriodo] = useState("mes");
  const [mesFiltro, setMesFiltro] = useState(() => obterDataAtual());
  const [dataInicioCustom, setDataInicioCustom] = useState("");
  const [dataFimCustom, setDataFimCustom] = useState("");
  const [busca, setBusca] = useState("");

  const [checks, setChecks] = useState([]);
  const [users, setUsers] = useState([]);
  const [calendarios, setCalendarios] = useState([]);
  const [excecoesCalendario, setExcecoesCalendario] = useState([]);
  const [regionais, setRegionais] = useState([]);
  const [unidadesCadastradas, setUnidadesCadastradas] = useState([]);
  const [turmasCadastradas, setTurmasCadastradas] = useState([]);
  const [secoesVisiveis, setSecoesVisiveis] = useState({ resumo: true, unidades: true, ranking: true });
  const algumaSecaoVisivel = Object.values(secoesVisiveis).some(Boolean);
  const precisaBaseCompleta = secoesVisiveis.resumo || secoesVisiveis.unidades;
  const baseCarregadaRef = useRef(false);
  const usuariosCarregadosRef = useRef(false);

  const [carregandoBase, setCarregandoBase] = useState(false);
  const [carregandoChecks, setCarregandoChecks] = useState(false);
  const [erroChecks, setErroChecks] = useState("");
  const carregando = carregandoBase || carregandoChecks;
  const [unidadeSelecionada, setUnidadeSelecionada] = useState(null);
  const [paginaAtual, setPaginaAtual] = useState(1);

  const ITENS_POR_PAGINA = 6;

  const cargoNormalizado = normalizarTexto(cargoUsuario);
  const unidadesEscopoNormalizadas = useMemo(() => extrairUnidades(unidadesEscopo), [unidadesEscopo]);
  const isDiretor = ["diretor", "direcao", "coordenador"].includes(cargoNormalizado);
  const isRegional = cargoNormalizado === "regional";

  useEffect(() => {
    if (!reportRequestPending) return;
    setMostrarRelatorios(true);
    onReportRequestHandled?.();
  }, [reportRequestPending, onReportRequestHandled]);

  useEffect(() => {
    function handleClickOutside(event) {
      if (filterRef.current && !filterRef.current.contains(event.target)) {
        setIsFilterOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // --- LÓGICA DE DADOS DO FIREBASE ---
  useEffect(() => {
    if (!algumaSecaoVisivel) { setCarregandoBase(false); return undefined; }
    if (!currentUser?.uid) { setCarregandoBase(false); return undefined; }
    let cancelado = false;
    const escopoCache = JSON.stringify({ cargo: cargoUsuario || "", unidadeFoco: unidadeFoco || "", unidades: unidadesEscopoNormalizadas.slice().sort() });
    const esperados = precisaBaseCompleta ? ["users", "calendarios", "excecoes_calendario", "unidades_db", "turmas_escolares"] : ["users"];
    const carregados = new Set();
    const cancelar = [];
    setCarregandoBase(true);
    const concluir = (nome) => {
      carregados.add(nome);
      if (carregados.size === esperados.length) {
        if (precisaBaseCompleta) baseCarregadaRef.current = true;
        setCarregandoBase(false);
      }
    };
    const observar = (nome, converter, aplicar) => {
      const chave = `overview:${escopoCache}:${nome}`;
      let recebeuSnapshot = false;
      const stop = subscribeCachedQuery(currentUser.uid, chave, collection(db, nome), converter, (lista) => {
        recebeuSnapshot = true;
        if (!cancelado) { aplicar(lista); concluir(nome); }
      }, (error) => {
        console.warn(`Erro ao sincronizar ${nome}:`, error);
        if (!cancelado) concluir(nome);
      });
      cancelar.push(stop);
      getCachedData(currentUser.uid, chave).then((record) => {
        if (!cancelado && !recebeuSnapshot && record) { aplicar(record.data); concluir(nome); }
      }).catch(() => {});
    };
    observar("users", (snap) => snap.docs.map((documento) => {
      const data = documento.data();
      return {
        id: documento.id, uid: data.uid || documento.id, nome: data.nome || "",
        email: normalizarTexto(data.email || ""), cargo: data.cargo || "", unidade: data.unidade || "",
        criadoEm: converterData(data.criadoEm) || new Date(0), turmas: data.turmas || "",
        disciplinas: data.disciplinas || [], unidadesInativas: data.unidadesInativas || [],
        disciplinasPorAno: data.disciplinasPorAno || {},
        turmasPorAno: data.turmasPorAno || {},
        unidadesPorAno: data.unidadesPorAno || {},
        unidadesInativasPorAno: data.unidadesInativasPorAno || {},
        turmasInativasPorAno: data.turmasInativasPorAno || {},
        disciplinasVinculadasEm: data.disciplinasVinculadasEm || {}, vinculosTurmaMateria: data.vinculosTurmaMateria || [],
        turmasInativas: data.turmasInativas || [], cargos: data.cargos || [], unidadesComando: data.unidadesComando || [],
      };
    }), (lista) => {
      usuariosCarregadosRef.current = true;
      setUsers(lista);
      setRegionais(lista.filter((usuario) => (usuario.cargos || []).some((cargo) => normalizarTexto(cargo) === "regional")));
    });
    if (precisaBaseCompleta) {
      observar("calendarios", (snap) => snap.docs.map((item) => ({ id: item.id, ...item.data() })), setCalendarios);
      observar("excecoes_calendario", (snap) => snap.docs.map((item) => ({ id: item.id, ...item.data() })), setExcecoesCalendario);
      observar("unidades_db", (snap) => snap.docs.map((item) => ({ id: item.id, nome: item.data().nome })).filter((item) => item.nome), setUnidadesCadastradas);
      observar("turmas_escolares", (snap) => snap.docs.map((item) => {
        const data = item.data();
        return !data.unidade || !data.turma || data.ativo === false ? null : { id: item.id, unidade: data.unidade, turma: data.turma, serie: data.serie || "", turno: data.turno || "" };
      }).filter(Boolean), setTurmasCadastradas);
    }
    return () => { cancelado = true; cancelar.forEach((stop) => stop()); };
  }, [algumaSecaoVisivel, precisaBaseCompleta, currentUser?.uid, cargoUsuario, unidadeFoco, unidadesEscopoNormalizadas]);

  useEffect(() => {
    if (!algumaSecaoVisivel || !currentUser?.uid) { setCarregandoChecks(false); return undefined; }
    let cancelado = false;
    let inicio;
    let fim;
    if (filtroPeriodo === "mes") {
      inicio = dataLocalString(new Date(mesFiltro.getFullYear(), mesFiltro.getMonth(), 1));
      fim = dataLocalString(new Date(mesFiltro.getFullYear(), mesFiltro.getMonth() + 1, 0));
    } else if (filtroPeriodo === "anual") {
      inicio = `${mesFiltro.getFullYear()}-01-01`;
      fim = `${mesFiltro.getFullYear()}-12-31`;
    } else if (dataInicioCustom && dataFimCustom) {
      inicio = dataInicioCustom;
      fim = dataFimCustom;
    } else {
      setChecks([]);
      setCarregandoChecks(false);
      setErroChecks("");
      return undefined;
    }

    const escopoLimitado = isRegional || isDiretor;
    const gruposUnidades = escopoLimitado
      ? agruparUnidades(unidadesEscopoNormalizadas)
      : [null];
    if (escopoLimitado && gruposUnidades.length === 0) {
      setChecks([]);
      setCarregandoChecks(false);
      setErroChecks("");
      return undefined;
    }

    const escopoCache = JSON.stringify({
      cargo: cargoUsuario || "",
      unidadeFoco: unidadeFoco || "",
      unidades: unidadesEscopoNormalizadas.slice().sort(),
      inicio,
      fim,
    });
    setCarregandoChecks(true);
    setErroChecks("");
    const mapear = (snapshot) => snapshot.docs.map((documento) => {
      const data = documento.data();
      return {
        id: documento.id, professorUid: data.professorUid || data.uid || "",
        professorEmail: normalizarTexto(data.professorEmail || data.email || ""), unidade: data.unidade || "",
        dataReal: data.dataReal || "", status: normalizarTexto(data.status), tipo: normalizarTexto(data.tipo),
        decisaoJustificativa: normalizarTexto(data.decisaoJustificativa || ""),
        turma: data.turma || "", serie: data.serie || "",
        observacao: data.observacao || data.observacaoAula || data.descricao || data.comentario || "",
        justificativa: data.justificativa || data.motivo || data.descricaoJustificativa || "",
        motivo: data.motivo || "", descricao: data.descricao || "", comentario: data.comentario || "", comentarios: data.comentarios || "",
      };
    });
    const resultados = gruposUnidades.map(() => null);
    const pararConsultas = gruposUnidades.map(() => () => {});

    function publicarResultados() {
      const porId = new Map();
      resultados.filter(Boolean).flat().forEach((check) => porId.set(check.id, check));
      setChecks([...porId.values()]);
      setCarregandoChecks(resultados.some((resultado) => resultado === null));
    }

    function filtrarPeriodo(lista) {
      return lista.filter((check) => check.dataReal >= inicio && check.dataReal <= fim);
    }

    function iniciarConsulta(indice, semFiltroDeData = false) {
      const grupo = gruposUnidades[indice];
      const filtros = [];
      if (grupo?.length === 1) filtros.push(where("unidade", "==", grupo[0]));
      else if (grupo?.length) filtros.push(where("unidade", "in", grupo));
      if (!semFiltroDeData) {
        filtros.push(where("dataReal", ">=", inicio), where("dataReal", "<=", fim));
      }
      const consulta = query(collection(db, "checks"), ...filtros);
      const chave = `overview:checks:${escopoCache}:parte:${indice}${semFiltroDeData ? ":compat" : ""}`;
      let recebeuSnapshot = false;
      const stop = subscribeCachedQuery(currentUser.uid, chave, consulta, mapear, (lista) => {
        recebeuSnapshot = true;
        if (cancelado) return;
        resultados[indice] = filtrarPeriodo(lista);
        publicarResultados();
      }, (error) => {
        if (!semFiltroDeData && grupo?.length && error.code === "failed-precondition") {
          pararConsultas[indice]();
          iniciarConsulta(indice, true);
          return;
        }
        console.error("Erro ao sincronizar Checks do período:", error);
        if (!cancelado) {
          resultados[indice] = [];
          setErroChecks("Não foi possível carregar os registros das unidades do seu perfil.");
          publicarResultados();
        }
      }, { keepAlive: false });
      pararConsultas[indice] = stop;
      getCachedData(currentUser.uid, chave).then((record) => {
        if (!cancelado && !recebeuSnapshot && record) {
          resultados[indice] = filtrarPeriodo(record.data);
          publicarResultados();
        }
      }).catch((error) => console.warn("Erro ao carregar Checks salvos:", error));
    }

    gruposUnidades.forEach((_, indice) => iniciarConsulta(indice));
    return () => {
      cancelado = true;
      pararConsultas.forEach((stop) => stop());
    };
  }, [filtroPeriodo, mesFiltro, dataInicioCustom, dataFimCustom, algumaSecaoVisivel, currentUser?.uid, cargoUsuario, unidadeFoco, unidadesEscopoNormalizadas, isRegional, isDiretor]);

  const dadosFiltrados = useMemo(() => {
    const vazio = { total: { concluidas: 0, pendentes: 0, justificadas: 0 }, porUnidade: [] };
    if (carregando) return vazio;

    const hoje = obterDataAtual();
    hoje.setHours(0, 0, 0, 0);
    const hojeString = dataLocalString(hoje);
    const limitePendencias = obterLimiteDePendencias(hoje);

    const inicioMesFiltro = new Date(mesFiltro.getFullYear(), mesFiltro.getMonth(), 1);
    const fimMesFiltro = new Date(mesFiltro.getFullYear(), mesFiltro.getMonth() + 1, 0);
    const inicioMesFiltroString = dataLocalString(inicioMesFiltro);
    const fimMesFiltroString = dataLocalString(fimMesFiltro);

    const total = { concluidas: 0, pendentes: 0, justificadas: 0 };
    const mapaUnidades = new Map();

    function garantirUnidade(nome) {
      const nomeReal = String(nome || "").trim();
      if (!nomeReal) return null;
      const chave = normalizarTexto(nomeReal);
      if (!mapaUnidades.has(chave)) {
        mapaUnidades.set(chave, {
          nome: nomeReal,
          regional: obterRegionalDaLista(nomeReal, regionais),
          c: 0, p: 0, j: 0, turmas: [], historico: [],
        });
      }
      return mapaUnidades.get(chave);
    }

    function unidadeEstaVisivel(nome) {
      if (!nome) return false;
      if ((isDiretor || isRegional) && !unidadeEstaNoEscopo(nome, unidadesEscopoNormalizadas)) return false;
      if (filtroRegional.length > 0 && !filtroRegional.includes(obterRegionalDaLista(nome, regionais))) return false;
      if (filtroUnidade.length > 0 && !filtroUnidade.some((unidade) => mesmaUnidade(unidade, nome))) return false;
      return true;
    }

    function periodoInclui(data) {
      if (!data) return false;
      if (filtroPeriodo === "mes") return data >= inicioMesFiltroString && data <= fimMesFiltroString;
      if (filtroPeriodo === "anual") return data.startsWith(mesFiltro.getFullYear().toString());
      if (filtroPeriodo === "custom") {
        const inicio = dataInicioCustom || "1970-01-01";
        const fim = dataFimCustom || "2100-01-01";
        return data >= inicio && data <= fim;
      }
      return data <= hojeString;
    }

    function adicionarTurma(unidade, turma) {
      if (!unidade || !turma) return;
      const unidadeAtual = garantirUnidade(unidade);
      if (!unidadeAtual) return;
      if (!unidadeAtual.turmas.some((item) => normalizarTexto(item) === normalizarTexto(turma))) {
        unidadeAtual.turmas.push(turma);
      }
    }

    unidadesCadastradas.forEach((unidade) => {
      if (unidadeEstaVisivel(unidade.nome)) garantirUnidade(unidade.nome);
    });

    checks.forEach((check) => {
      if (check.unidade && unidadeEstaVisivel(check.unidade)) garantirUnidade(check.unidade);
    });

    turmasCadastradas.forEach((turma) => {
      if (unidadeEstaVisivel(turma.unidade)) adicionarTurma(turma.unidade, turma.turma);
    });

    users.forEach((user) => {
      const mapaTurmas = obterTurmasAtivas(user);
      Object.entries(mapaTurmas || {}).forEach(([unidade, turmas]) => {
        if (!unidadeEstaVisivel(unidade)) return;
        garantirUnidade(unidade);
        (turmas || []).forEach((turma) => adicionarTurma(unidade, turma));
      });
      obterUnidadesDoCampo(user.unidade).forEach((unidade) => {
        if (unidadeEstaVisivel(unidade)) garantirUnidade(unidade);
      });
    });

    const checksValidos = checks.filter((check) => {
      if (!check?.unidade || !check?.dataReal || !unidadeEstaVisivel(check.unidade) || check.dataReal > hojeString) return false;
      if (!periodoInclui(check.dataReal) || checkFoiCancelado(check)) return false;
      return checkEhConcluido(check) || checkEhJustificado(check) || checkEstaPendente(check);
    });

    const datasCalendarios = new Set();
    calendarios.forEach((calendario) => {
      const inicio = converterData(calendario.inicio);
      const fim = converterData(calendario.fim);
      if (!inicio || !fim) return;
      gerarDiasUteis(inicio, fim).forEach((dia) => datasCalendarios.add(dia));
    });
    const diasUteisAno = [...datasCalendarios].sort();

    function excecaoAbrangeTurma(excecao, unidade, turma) {
      if (!excecaoAbrangeUnidade(excecao, unidade)) return false;
      if (excecao.tipo === "todas") return true;
      if (excecao.tipo === "serie") {
        return normalizarTurma(excecao.serie) === normalizarTurma(extrairSerieTurma(turma) || turma);
      }
      if (excecao.tipo === "turma") return normalizarTurma(excecao.turma) === normalizarTurma(turma);
      return false;
    }

    const anoLetivo = obterAnoLetivoAtual();
    let professoresVisiveis = users.filter((user) =>
      (obterValorPorAno(user.disciplinasPorAno, anoLetivo, user.disciplinas || []) || []).length > 0
    );

    if (isDiretor || isRegional) {
      professoresVisiveis = professoresVisiveis.filter((user) => obterUnidadesDoCampo(user.unidade).some((unidade) => unidadeEstaNoEscopo(unidade, unidadesEscopoNormalizadas)));
    } else {
      if (filtroRegional.length > 0) {
        professoresVisiveis = professoresVisiveis.filter((user) => obterUnidadesDoCampo(user.unidade).some((unidade) => filtroRegional.includes(obterRegionalDaLista(unidade, regionais))));
      }
      if (filtroUnidade.length > 0) {
        professoresVisiveis = professoresVisiveis.filter((user) => obterUnidadesDoCampo(user.unidade).some((unidade) => filtroUnidade.some((filtro) => mesmaUnidade(filtro, unidade))));
      }
    }

    professoresVisiveis.forEach((professor) => {
      const turmasAtivas = obterTurmasAtivas(professor);
      const turmasVisiveis = Object.fromEntries(
        Object.entries(turmasAtivas).filter(([unidade]) => unidadeEstaVisivel(unidade))
      );
      if (!Object.values(turmasVisiveis).some((turmas) => turmas.length > 0)) return;

      const checksProfessor = checksValidos.filter((check) => {
        if (check.professorUid) return check.professorUid === professor.uid;
        return Boolean(check.professorEmail && check.professorEmail === normalizarTexto(professor.email));
      });

      const resumoProfessor = calcularResumoPorTurma({
        turmasPorUnidade: turmasVisiveis,
        checks: checksProfessor,
        dias: diasUteisAno,
        dataCadastro: obterDataInicioCadastro(professor),
        hoje: hojeString,
        limitePendencias,
        pertenceAoPeriodo: (data) => periodoInclui(dataLocalString(data)),
        isDiaLetivo: (data, turma, _serie, unidade) => {
          const dia = dataLocalString(data);
          return !calendarios.some((calendario) => {
            const inicio = converterData(calendario.inicio);
            const fim = converterData(calendario.fim);
            if (!inicio || !fim || dia < dataLocalString(inicio) || dia > dataLocalString(fim)) return false;
            const excecoesDoCalendario = [
              ...(Array.isArray(calendario.excecoes) ? calendario.excecoes : []),
              ...excecoesCalendario.filter((excecao) => !excecao.calendarioId || excecao.calendarioId === calendario.id),
            ];
            return excecoesDoCalendario.some((excecao) =>
              excecaoAbrangeDia(excecao, dia) && excecaoAbrangeTurma(excecao, unidade, turma)
            );
          });
        },
        inicioVinculoTurma: (unidade, turma) => obterInicioVinculoTurma(professor, unidade, turma),
      });

      total.concluidas += resumoProfessor.total.concluidas;
      total.pendentes += resumoProfessor.total.pendentes;
      total.justificadas += resumoProfessor.total.justificadas;

      resumoProfessor.porUnidade.forEach((resumoUnidade) => {
        const unidadeAtual = garantirUnidade(resumoUnidade.unidade);
        if (!unidadeAtual) return;
        unidadeAtual.c += resumoUnidade.c;
        unidadeAtual.p += resumoUnidade.p;
        unidadeAtual.j += resumoUnidade.j;
      });

      resumoProfessor.slots.forEach((slot) => {
        const unidadeAtual = garantirUnidade(slot.unidade);
        if (!unidadeAtual) return;
        const check = slot.check || {};
        unidadeAtual.historico.push({
          id: check.id || `pendente-${professor.uid}-${normalizarTexto(slot.unidade)}-${normalizarTurma(slot.turma)}-${slot.dia}`,
          tipo: check.tipo || "aula",
          status: slot.status === "justificadas" ? "justificado" : slot.status === "concluidas" ? "realizado" : "pendente",
          unidade: slot.unidade,
          data: slot.dia,
          dataFormatada: formatarData(slot.dia),
          turma: slot.turma,
          responsavel: professor.nome || "",
          responsavelUid: professor.uid,
          observacao: check.observacao || "",
          justificativa: check.justificativa || "",
          motivo: check.motivo || "",
          descricao: check.descricao || "",
          comentario: check.comentario || "",
          comentarios: check.comentarios || "",
        });
      });
    });

    const porUnidade = Array.from(mapaUnidades.values());
    porUnidade.forEach((unidade) => {
      unidade.turmas.sort((a, b) => a.localeCompare(b, "pt-BR"));
      unidade.historico.sort((a, b) => b.data.localeCompare(a.data));
    });
    porUnidade.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

    return { total, porUnidade };
  }, [checks, users, calendarios, excecoesCalendario, regionais, unidadesCadastradas, turmasCadastradas, filtroRegional, filtroUnidade, filtroPeriodo, mesFiltro, dataInicioCustom, dataFimCustom, isDiretor, isRegional, unidadesEscopoNormalizadas, carregando]);

  useEffect(() => {
    onReportDataChange?.({
      dadosFiltrados,
      users,
      calendarios,
      excecoesCalendario,
      filtroPeriodo,
      mesFiltro,
      dataInicioCustom,
      dataFimCustom,
    });
  }, [dadosFiltrados, users, calendarios, excecoesCalendario, filtroPeriodo, mesFiltro, dataInicioCustom, dataFimCustom, onReportDataChange]);

  const unidadesBuscadas = useMemo(() => {
    return dadosFiltrados.porUnidade.filter((unidade) =>
      unidade.nome.toLowerCase().includes(busca.toLowerCase()) ||
      (unidade.regional && unidade.regional.toLowerCase().includes(busca.toLowerCase()))
    );
  }, [dadosFiltrados.porUnidade, busca]);

  const rankingProfessores = useMemo(() => {
    if (carregando) return [];
    const anoLetivo = obterAnoLetivoAtual();
    const hoje = dataLocalString(obterDataAtual());
    const inicioMes = dataLocalString(new Date(mesFiltro.getFullYear(), mesFiltro.getMonth(), 1));
    const fimMes = dataLocalString(new Date(mesFiltro.getFullYear(), mesFiltro.getMonth() + 1, 0));

    function periodoInclui(data) {
      if (!data || data > hoje) return false;
      if (filtroPeriodo === "mes") return data >= inicioMes && data <= fimMes;
      if (filtroPeriodo === "anual") return data.startsWith(String(mesFiltro.getFullYear()));
      if (filtroPeriodo === "custom") return data >= (dataInicioCustom || "1970-01-01") && data <= (dataFimCustom || "2100-01-01");
      return data <= hoje;
    }

    function unidadeVisivel(unidade) {
      if (!unidade) return false;
      if ((isDiretor || isRegional) && !unidadeEstaNoEscopo(unidade, unidadesEscopoNormalizadas)) return false;
      if (filtroRegional.length && !filtroRegional.includes(obterRegionalDaLista(unidade, regionais))) return false;
      if (filtroUnidade.length && !filtroUnidade.some((item) => mesmaUnidade(item, unidade))) return false;
      return true;
    }

    const mapaProfessores = new Map();
    const professores = users.filter((user) => {
      const cargos = [...(Array.isArray(user.cargos) ? user.cargos : []), user.cargo].filter(Boolean).map(normalizarTexto);
      const disciplinas = obterValorPorAno(user.disciplinasPorAno, anoLetivo, user.disciplinas || []);
      return cargos.includes("professor") || (Array.isArray(disciplinas) && disciplinas.length > 0);
    });

    const usuariosPorUid = new Map();
    const usuariosPorEmail = new Map();

    professores.forEach((professor) => {
      if (professor.uid) usuariosPorUid.set(professor.uid, professor);
      if (professor.email) usuariosPorEmail.set(normalizarTexto(professor.email), professor);
    });

    checks.forEach((check) => {
      if (!check.unidade || !check.dataReal || !periodoInclui(check.dataReal) || !unidadeVisivel(check.unidade) || checkFoiCancelado(check)) return;
      if (!checkEhConcluido(check) && !checkEhJustificado(check) && !checkEstaPendente(check)) return;

      let professor = check.professorUid ? usuariosPorUid.get(check.professorUid) : null;
      if (!professor && check.professorEmail) professor = usuariosPorEmail.get(normalizarTexto(check.professorEmail));
      if (!professor) return;

      const unidade = String(check.unidade).trim();
      if (obterUnidadesDoCampo(professor.unidade).length > 0 && !usuarioPossuiUnidade(professor, unidade) && !Object.keys(parseTurmasPorUnidade(professor.turmas) || {}).some((item) => mesmaUnidade(item, unidade))) return;

      const chaveProfessor = professor.uid || professor.email;
      const chave = `${normalizarTexto(unidade)}|${chaveProfessor}`;

      if (!mapaProfessores.has(chave)) {
        mapaProfessores.set(chave, {
          uid: professor.uid, nome: professor.nome || "Professor sem nome", email: professor.email || "", unidade,
          concluidas: 0, pendentes: 0, justificadas: 0,
        });
      }

      const registro = mapaProfessores.get(chave);
      if (checkEhConcluido(check)) registro.concluidas++;
      else if (checkEhJustificado(check)) registro.justificadas++;
      else if (checkEstaPendente(check)) registro.pendentes++;
    });

    return Array.from(mapaProfessores.values()).map((professor) => {
      const total = professor.concluidas + professor.pendentes + professor.justificadas;
      return { ...professor, total, percentual: total ? Math.round((professor.concluidas / total) * 100) : 0 };
    });
  }, [checks, users, filtroPeriodo, mesFiltro, dataInicioCustom, dataFimCustom, filtroRegional, filtroUnidade, regionais, isDiretor, isRegional, unidadesEscopoNormalizadas, carregando]);

  const totalGeral = dadosFiltrados.total.concluidas + dadosFiltrados.total.pendentes + dadosFiltrados.total.justificadas;
  const percentualConcluidas = totalGeral > 0 ? Math.round((dadosFiltrados.total.concluidas / totalGeral) * 100) : 0;
  const percentualConcluidasExato = totalGeral > 0 ? (dadosFiltrados.total.concluidas / totalGeral) * 100 : 0;
  const percentualPendentesExato = totalGeral > 0 ? (dadosFiltrados.total.pendentes / totalGeral) * 100 : 0;
  const gradienteRegistros = totalGeral > 0
    ? `conic-gradient(#111827 0% ${percentualConcluidasExato}%, #ef4444 ${percentualConcluidasExato}% ${percentualConcluidasExato + percentualPendentesExato}%, #f59e0b ${percentualConcluidasExato + percentualPendentesExato}% 100%)`
    : "#e5e7eb";
  
  const abrirUnidadeDoResumo = () => {
    if (!isDiretor) return;
    const unidade = dadosFiltrados.porUnidade.find((item) => mesmaUnidade(item.nome, unidadeFoco)) || {
      nome: unidadeFoco,
      c: 0, p: 0, j: 0, turmas: [], historico: [],
    };
    setUnidadeSelecionada(unidade);
  };

  const alternarSecao = (secao) => setSecoesVisiveis((atual) => ({ ...atual, [secao]: !atual[secao] }));
  const totalPaginas = Math.ceil(unidadesBuscadas.length / ITENS_POR_PAGINA);

  const unidadesPaginadas = useMemo(() => {
    const inicio = (paginaAtual - 1) * ITENS_POR_PAGINA;
    return unidadesBuscadas.slice(inicio, inicio + ITENS_POR_PAGINA);
  }, [unidadesBuscadas, paginaAtual]);

  useEffect(() => {
    setPaginaAtual(1);
  }, [filtroRegional, filtroUnidade, filtroPeriodo, mesFiltro, dataInicioCustom, dataFimCustom, busca]);

  const handlePrev = () => {
    const novaData = new Date(mesFiltro);
    if (filtroPeriodo === "anual") novaData.setFullYear(novaData.getFullYear() - 1);
    else novaData.setMonth(novaData.getMonth() - 1);
    setMesFiltro(novaData);
  };

  const handleNext = () => {
    const novaData = new Date(mesFiltro);
    if (filtroPeriodo === "anual") novaData.setFullYear(novaData.getFullYear() + 1);
    else novaData.setMonth(novaData.getMonth() + 1);
    setMesFiltro(novaData);
  };

  const labelPeriodo = filtroPeriodo === "anual" ? mesFiltro.getFullYear() : `${meses[mesFiltro.getMonth()]} ${mesFiltro.getFullYear()}`;

  return (
    <>
      <div className="h-[740px] overflow-hidden p-5">
      {unidadeSelecionada ? (
        <UnitDetailsModal
          unidade={unidadeSelecionada}
          onClose={() => setUnidadeSelecionada(null)}
        />
      ) : (
      <div className="h-full overflow-y-auto hide-scrollbar">
      {erroChecks && (
        <p role="alert" className="mb-4 rounded-xl border border-rose-100 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
          {erroChecks}
        </p>
      )}
      <div className="mb-8">
        <h1 className="text-2xl font-bold tracking-tight text-[#111] mb-1">Visão Geral</h1>
        <p className="text-gray-500 text-sm">Visualize as métricas e o desempenho das suas unidades.</p>
      </div>

      {/* Filtros e Ações */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
        <div className="flex items-center gap-2">
          
          {/* Botão de Filtro com Dropdown */}
          <div className="relative" ref={filterRef}>
            <button 
              onClick={() => setIsFilterOpen(!isFilterOpen)}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-semibold transition-colors ${
                filtroPeriodo !== "mes" || filtroUnidade.length > 0 
                  ? "bg-black text-white" 
                  : "bg-gray-100 hover:bg-gray-200 text-gray-800"
              }`}
            >
              <Filter size={14} /> 
              {filtroUnidade.length > 0 ? filtroUnidade[0] : "Filtros"}
              <ChevronDown size={14} className="ml-1 opacity-60" />
            </button>

            {/* Dropdown do Filtro */}
            {isFilterOpen && (
              <div className="absolute top-full mt-2 left-0 w-72 bg-white border border-gray-200 rounded-xl shadow-lg z-50 p-4 animate-fade-in">
                <div className="mb-4">
                  <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-2 block">Período</span>
                  <div className="flex gap-1.5 bg-gray-50 p-1 rounded-xl border border-gray-100">
                    {[{id:"mes", l:"Mensal"}, {id:"anual", l:"Anual"}].map(p => (
                      <button 
                        key={p.id} 
                        onClick={() => setFiltroPeriodo(p.id)}
                        className={`flex-1 text-xs font-bold py-2 rounded-lg transition-all ${
                          filtroPeriodo === p.id ? 'bg-white text-gray-900 shadow-sm ring-1 ring-black/5' : 'text-gray-500 hover:text-gray-900'
                        }`}
                      >
                        {p.l}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="mb-4 flex items-center justify-between bg-gray-50 rounded-xl p-1 border border-gray-100">
                  <button onClick={handlePrev} className="p-2 rounded-lg hover:bg-white hover:shadow-sm transition"><ChevronLeft size={14} /></button>
                  <span className="text-xs font-bold text-gray-700">{labelPeriodo}</span>
                  <button onClick={handleNext} className="p-2 rounded-lg hover:bg-white hover:shadow-sm transition"><ChevronRight size={14} /></button>
                </div>

                {unidadesEscopo?.length > 0 && (
                  <div>
                    <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-2 block">Unidade</span>
                    <div className="relative">
                      <select 
                        value={filtroUnidade[0] || "todas"} 
                        onChange={(e) => setFiltroUnidade(e.target.value === "todas" ? [] : [e.target.value])}
                        className="w-full text-sm font-semibold text-gray-700 p-2.5 bg-gray-50 border border-gray-200 rounded-xl outline-none focus:border-gray-400 appearance-none cursor-pointer"
                      >
                        <option value="todas">Todas as Unidades</option>
                        {unidadesEscopo.map(u => <option key={u} value={u}>{u}</option>)}
                      </select>
                      <ChevronDown size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

       
      </div>

      {/* GRÁFICOS lado a lado */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
        
        {/* Card: Performance */}
        <div className="bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden flex flex-col">
          <div className="border-b border-gray-100 p-4 bg-gray-50/50">
            <h3 className="text-sm font-semibold text-gray-800">Performance</h3>
          </div>
          <div className="p-6 flex flex-col items-center justify-center flex-1">
             <div className="text-center">
                <p className="text-5xl font-extrabold tracking-tighter text-gray-900">{percentualConcluidas}%</p>
                <p className="text-sm font-medium text-gray-500 mt-2">Média de Conclusão</p>
             </div>
          </div>
        </div>

        {/* Card: Events (Rosca) */}
        <div className="bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden flex flex-col">
          <div className="border-b border-gray-100 p-4 bg-gray-50/50 flex items-center gap-1.5">
            <h3 className="text-sm font-semibold text-gray-800">Total de Registros</h3>
            <Info size={14} className="text-gray-400" />
          </div>
          <div className="p-6 flex flex-col items-center justify-center flex-1">
            <div
              role="img"
              aria-label={`Total ${totalGeral} checks: ${dadosFiltrados.total.concluidas} concluídas, ${dadosFiltrados.total.pendentes} pendentes e ${dadosFiltrados.total.justificadas} justificadas`}
              className="relative flex h-40 w-40 items-center justify-center rounded-full p-5"
              style={{ background: gradienteRegistros }}
            >
              <div className="flex h-full w-full flex-col items-center justify-center rounded-full bg-white text-center">
                <span className="block text-2xl font-bold text-gray-900">{totalGeral}</span>
                <span className="block text-[10px] text-gray-500">Total de checks</span>
                <span className="mt-1 block text-xs font-semibold text-gray-700">{percentualConcluidas}% concluídos</span>
              </div>
            </div>
            <div className="mt-5 grid w-full max-w-md grid-cols-3 gap-2 text-center">
              <div className="min-w-0">
                <span className="mx-auto mb-1 block h-2.5 w-2.5 rounded-full bg-gray-900" />
                <p className="text-[10px] font-medium text-gray-500">Concluídas</p>
                <p className="text-sm font-bold tabular-nums text-gray-900">{dadosFiltrados.total.concluidas}</p>
              </div>
              <div className="min-w-0">
                <span className="mx-auto mb-1 block h-2.5 w-2.5 rounded-full bg-red-500" />
                <p className="text-[10px] font-medium text-gray-500">Pendentes</p>
                <p className="text-sm font-bold tabular-nums text-gray-900">{dadosFiltrados.total.pendentes}</p>
              </div>
              <div className="min-w-0">
                <span className="mx-auto mb-1 block h-2.5 w-2.5 rounded-full bg-amber-500" />
                <p className="text-[10px] font-medium text-gray-500">Justificadas</p>
                <p className="text-sm font-bold tabular-nums text-gray-900">{dadosFiltrados.total.justificadas}</p>
              </div>
            </div>
          </div>
        </div>

      </div>

      {/* SEÇÕES DETALHADAS */}
      <div className="space-y-8">
        <OverviewUnits
          isDiretor={false}
          porUnidade={unidadesPaginadas}
          onOpenUnit={setUnidadeSelecionada}
          visivel={secoesVisiveis.unidades}
          onAlternarVisibilidade={() => alternarSecao("unidades")}
          carregando={carregando}
        />

        {totalPaginas > 1 && (
          <div className="flex items-center justify-between border-t border-gray-100 pt-5">
            <span className="text-sm font-medium text-gray-500">
              Página {paginaAtual} de {totalPaginas}
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setPaginaAtual((pagina) => Math.max(1, pagina - 1))}
                disabled={paginaAtual === 1}
                className="flex h-10 w-10 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-600 shadow-sm transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronLeft size={18} />
              </button>
              <button
                onClick={() => setPaginaAtual((pagina) => Math.min(totalPaginas, pagina + 1))}
                disabled={paginaAtual === totalPaginas}
                className="flex h-10 w-10 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-600 shadow-sm transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronRight size={18} />
              </button>
            </div>
          </div>
        )}

        <OverviewTeacherRanking
          professores={rankingProfessores}
          unidades={dadosFiltrados.porUnidade.map((unidade) => unidade.nome)}
          visivel={secoesVisiveis.ranking}
          onAlternarVisibilidade={() => alternarSecao("ranking")}
          carregando={carregando}
        />
      </div>
      </div>
      )}

      {mostrarRelatorios && (
        <OverviewReportsModal
          onClose={() => setMostrarRelatorios(false)}
          dadosFiltrados={dadosFiltrados}
          users={users}
          excecoesCalendario={excecoesCalendario}
          calendarios={calendarios}
          filtroPeriodo={filtroPeriodo}
          mesFiltro={mesFiltro}
          dataInicioCustom={dataInicioCustom}
          dataFimCustom={dataFimCustom}
          initialFormat={formatoInicialRelatorio}
        />
      )}

      <ChatModal aberto={chat.aberto} onClose={chat.fechar} />
      </div>
    </>
  );
}