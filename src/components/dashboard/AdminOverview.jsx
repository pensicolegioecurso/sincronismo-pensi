import { useState, useEffect, useMemo, useRef } from "react";
import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "../../services/firebase";
import { getCachedData } from "../../services/cache/cacheService";
import { subscribeCachedQuery } from "../../services/cache/cacheSync";
import { extrairSerieTurma, normalizarTurma, parseTurmasPorUnidade } from "../../utils/turmas";
import { obterTurmasAtivas } from "../../utils/turmasAtivas";
import { calcularResumoPorTurma, classificarStatusCheck } from "../../utils/classDaySummary";
import { obterInicioVinculoTurma } from "../../utils/vinculosTurmaMateria";
import { obterDataAtual, obterLimiteDePendencias } from "../../config/dataAtual";
import { Building2, ChevronLeft, ChevronRight, Filter, Info, ChevronDown, Eye, EyeOff } from "lucide-react";
import { extrairUnidades, unidadeDentroDoEscopo } from "../../utils/unidades";
import { obterAnoLetivoAtual, obterValorPorAno } from "../../utils/anoLetivo";

import { ChatModal } from "../../features/chat/components/ChatModal";
import { useChatModal } from "../../features/chat/hooks/useChatModal";

import OverviewReportsModal from "./overview/OverviewReportsModal";
import UnitDetailsModal from "./overview/UnitDetailsModal";
import OverviewTeacherRanking from "./overview/OverviewTeacherRanking";
import BottomSheetShell from "./BottomSheetShell";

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

function obterUnidadesDoUsuarioNoAno(usuario, anoLetivo) {
  return obterUnidadesDoCampo(
    obterValorPorAno(usuario?.unidadesPorAno, anoLetivo, usuario?.unidade)
  );
}

function unidadeEstaNoEscopo(unidade, escopo = []) {
  return unidadeDentroDoEscopo(unidade, escopo);
}

function usuarioPossuiUnidade(usuario, unidade, anoLetivo) {
  return obterUnidadesDoUsuarioNoAno(usuario, anoLetivo).some((item) =>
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
  return classificarStatusCheck(check) === "justificadas";
}

function checkEstaPendente(check) {
  return classificarStatusCheck(check) === "pendentes";
}

function checkEhConcluido(check) {
  return classificarStatusCheck(check) === "concluidas";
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

const DADOS_TOUR_OVERVIEW = {
  total: { concluidas: 24, pendentes: 6, justificadas: 3 },
  porUnidade: [
    { nome: "Unidade Aurora", regional: "Regional Exemplo", c: 14, p: 3, j: 1, turmas: ["7º ano A", "8º ano B"], historico: [] },
    { nome: "Unidade Horizonte", regional: "Regional Exemplo", c: 10, p: 3, j: 2, turmas: ["6º ano A", "9º ano B"], historico: [] },
  ],
};

const RANKING_TOUR = [
  { uid: "tour-prof-1", nome: "Ana Exemplo", unidade: "Unidade Aurora", concluidas: 14, pendentes: 3, justificadas: 1, total: 18, percentual: 78 },
  { uid: "tour-prof-2", nome: "João Exemplo", unidade: "Unidade Horizonte", concluidas: 10, pendentes: 3, justificadas: 2, total: 15, percentual: 67 },
];

// --- COMPONENTE PRINCIPAL ---

function AdminOverviewLive({
  tourDemo = false,
  onTourInteraction,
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

  const [checks, setChecks] = useState([]);
  const [users, setUsers] = useState([]);
  const [calendarios, setCalendarios] = useState([]);
  const [excecoesCalendario, setExcecoesCalendario] = useState([]);
  const [regionais, setRegionais] = useState([]);
  const [unidadesCadastradas, setUnidadesCadastradas] = useState([]);
  const [carregandoDetalhesUnidade, setCarregandoDetalhesUnidade] = useState(false);
  const [erroDetalhesUnidade, setErroDetalhesUnidade] = useState("");
  const [secoesVisiveis, setSecoesVisiveis] = useState({ resumo: false, unidades: false, ranking: false });
  const [estatisticasVisiveis, setEstatisticasVisiveis] = useState({
    performance: false,
    registros: false,
  });
  const [carregandoBase, setCarregandoBase] = useState(false);
  const [carregandoChecks, setCarregandoChecks] = useState(false);
  const [erroChecks, setErroChecks] = useState("");
  const carregando = carregandoBase || carregandoChecks;
  const [unidadeSelecionada, setUnidadeSelecionada] = useState(null);
  const [seletorUnidadesAberto, setSeletorUnidadesAberto] = useState(false);
  const [unidadesDisponiveis, setUnidadesDisponiveis] = useState([]);
  const [erroUnidades, setErroUnidades] = useState("");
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

  // Carrega os dados necessários às métricas; detalhes das unidades são consultados sob demanda.
  useEffect(() => {
    if (tourDemo || !currentUser?.uid) {
      return undefined;
    }

    let cancelado = false;
    const uid = currentUser.uid;
    const consultasChecksRestritas = isDiretor || isRegional;
    const consultas = [
      {
        chave: "overview:users",
        area: "base",
        referencia: collection(db, "users"),
        aplicar: (dados) => {
          const perfis = dados.map((data) => ({
            id: data.id,
            uid: data.uid || data.id,
            nome: data.nome || "",
            email: normalizarTexto(data.email || ""),
            cargo: data.cargo || "",
            unidade: data.unidade || "",
            criadoEm: converterData(data.criadoEm) || new Date(0),
            turmas: data.turmas || "",
            disciplinas: data.disciplinas || [],
            unidadesInativas: data.unidadesInativas || [],
            disciplinasPorAno: data.disciplinasPorAno || {},
            turmasPorAno: data.turmasPorAno || {},
            unidadesPorAno: data.unidadesPorAno || {},
            unidadesInativasPorAno: data.unidadesInativasPorAno || {},
            turmasInativasPorAno: data.turmasInativasPorAno || {},
            disciplinasVinculadasEm: data.disciplinasVinculadasEm || {},
            vinculosTurmaMateria: data.vinculosTurmaMateria || [],
            turmasInativas: data.turmasInativas || [],
            cargos: data.cargos || [],
            unidadesComando: data.unidadesComando || [],
          }));
          setUsers(perfis);
          setRegionais(perfis.filter((usuario) =>
            [...(usuario.cargos || []), usuario.cargo].some((cargo) => normalizarTexto(cargo) === "regional")
          ));
        },
      },
      {
        chave: "calendarios",
        uidCache: "public",
        area: "base",
        referencia: collection(db, "calendarios"),
        aplicar: setCalendarios,
      },
      {
        chave: "excecoes_calendario:todos",
        area: "base",
        referencia: collection(db, "excecoes_calendario"),
        aplicar: setExcecoesCalendario,
      },
      ...(consultasChecksRestritas
        ? unidadesEscopoNormalizadas.map((unidade) => ({
          chave: `overview:checks:unidade:${encodeURIComponent(unidade)}`,
          area: "checks",
          referencia: query(collection(db, "checks"), where("unidade", "==", unidade)),
        }))
        : [{
          chave: "overview:checks:todos",
          area: "checks",
          referencia: collection(db, "checks"),
        }]),
    ];
    const consultasChecks = consultas.filter((consulta) => consulta.area === "checks");
    const pendentesBase = new Set(consultas.filter((consulta) => consulta.area === "base").map((consulta) => consulta.chave));
    const pendentesChecks = new Set(consultasChecks.map((consulta) => consulta.chave));
    const checksPorConsulta = new Map();
    const desinscricoes = [];

    setCarregandoBase(true);
    setCarregandoChecks(consultasChecks.length > 0);
    setChecks([]);
    setUsers([]);
    setRegionais([]);
    setCalendarios([]);
    setExcecoesCalendario([]);
    setErroChecks(consultasChecksRestritas && !unidadesEscopoNormalizadas.length
      ? "Não foi possível identificar as unidades do seu perfil."
      : "");

    const concluirConsulta = (consulta) => {
      const pendentes = consulta.area === "checks" ? pendentesChecks : pendentesBase;
      if (!pendentes.delete(consulta.chave)) return;
      if (consulta.area === "checks" && pendentesChecks.size === 0) setCarregandoChecks(false);
      if (consulta.area === "base" && pendentesBase.size === 0) setCarregandoBase(false);
    };

    const mapearSnapshot = (snapshot) => snapshot.docs.map((documento) => ({
      ...documento.data(),
      id: documento.id,
    }));
    const aplicarDados = (consulta, dados) => {
      if (consulta.area === "base") {
        consulta.aplicar(dados);
        return;
      }

      const checks = dados.map((data) => ({
        id: data.id,
        professorUid: data.professorUid || data.uid || "",
        professorEmail: normalizarTexto(data.professorEmail || data.email || ""),
        unidade: data.unidade || "",
        dataReal: data.dataReal || "",
        status: normalizarTexto(data.status),
        tipo: normalizarTexto(data.tipo),
        decisaoJustificativa: normalizarTexto(data.decisaoJustificativa || ""),
        turma: data.turma || "",
        serie: data.serie || "",
        observacao: data.observacao || data.observacaoAula || data.descricao || data.comentario || "",
        justificativa: data.justificativa || data.motivo || data.descricaoJustificativa || "",
        motivo: data.motivo || "",
        descricao: data.descricao || "",
        comentario: data.comentario || "",
        comentarios: data.comentarios || "",
      }));
      checksPorConsulta.set(consulta.chave, checks);
      const checksUnicos = new Map();
      [...checksPorConsulta.values()].flat().forEach((check) => checksUnicos.set(check.id, check));
      setChecks([...checksUnicos.values()]);
    };

    async function carregarCacheEAssinar() {
      try {
        const caches = await Promise.all(consultas.map((consulta) =>
          getCachedData(consulta.uidCache || uid, consulta.chave)
        ));
        if (cancelado) return;
        caches.forEach((cache, index) => {
          if (!cache) return;
          const consulta = consultas[index];
          aplicarDados(consulta, cache.data || []);
          concluirConsulta(consulta);
        });

        consultas.forEach((consulta) => {
          const desinscrever = subscribeCachedQuery(
            consulta.uidCache || uid,
            consulta.chave,
            consulta.referencia,
            mapearSnapshot,
            (dados) => {
              if (cancelado) return;
              aplicarDados(consulta, dados);
              concluirConsulta(consulta);
            },
            (error) => {
              console.error(`Erro ao sincronizar ${consulta.chave}:`, error);
              if (cancelado) return;
              setErroChecks("Não foi possível carregar os dados das unidades do seu perfil.");
              concluirConsulta(consulta);
            }
          );
          desinscricoes.push(desinscrever);
        });
      } catch (error) {
        console.error("Erro ao inicializar o cache do painel:", error);
        if (!cancelado) {
          setErroChecks("Não foi possível carregar os dados das unidades do seu perfil.");
          setCarregandoBase(false);
          setCarregandoChecks(false);
        }
      }
    }

    carregarCacheEAssinar();
    return () => {
      cancelado = true;
      desinscricoes.forEach((desinscrever) => desinscrever());
    };
  }, [tourDemo, currentUser?.uid, unidadesEscopoNormalizadas, isDiretor, isRegional]);

  useEffect(() => {
    const nomeUnidade = unidadeSelecionada?.nome;
    if (tourDemo || !currentUser?.uid || !nomeUnidade) return undefined;

    let cancelado = false;

    async function carregarDetalhesUnidade() {
      try {
        const unidadeSnap = await getDocs(query(collection(db, "unidades_db"), where("nome", "==", nomeUnidade)));
        if (cancelado) return;

        const dadosUnidade = unidadeSnap.docs[0]?.data();
        if (dadosUnidade?.regional) {
          setUnidadeSelecionada((atual) => atual && mesmaUnidade(atual.nome, nomeUnidade)
            ? { ...atual, regional: dadosUnidade.regional }
            : atual);
        }
      } catch (error) {
        console.error("Erro ao carregar detalhes da unidade:", error);
        if (!cancelado) setErroDetalhesUnidade("Não foi possível carregar os detalhes desta unidade.");
      } finally {
        if (!cancelado) setCarregandoDetalhesUnidade(false);
      }
    }

    carregarDetalhesUnidade();
    return () => { cancelado = true; };
  }, [tourDemo, currentUser?.uid, unidadeSelecionada?.nome]);

  const dadosFiltrados = useMemo(() => {
    if (tourDemo) return DADOS_TOUR_OVERVIEW;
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
    const anoLetivo = obterAnoLetivoAtual();

    function garantirUnidade(nome) {
      const nomeReal = String(nome || "").trim();
      if (!nomeReal) return null;
      const chave = normalizarTexto(nomeReal);
      if (!mapaUnidades.has(chave)) {
        mapaUnidades.set(chave, {
          nome: nomeReal,
          regional: unidadeSelecionada && mesmaUnidade(nomeReal, unidadeSelecionada.nome)
            ? unidadeSelecionada.regional || ""
            : obterRegionalDaLista(nomeReal, regionais),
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

    users.forEach((user) => {
      const mapaTurmas = obterTurmasAtivas(user);
      Object.entries(mapaTurmas || {}).forEach(([unidade, turmas]) => {
        if (!unidadeEstaVisivel(unidade)) return;
        garantirUnidade(unidade);
        (turmas || []).forEach((turma) => adicionarTurma(unidade, turma));
      });
      obterUnidadesDoUsuarioNoAno(user, anoLetivo).forEach((unidade) => {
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

    let professoresVisiveis = users.filter((user) =>
      (obterValorPorAno(user.disciplinasPorAno, anoLetivo, user.disciplinas || []) || []).length > 0
    );

    if (isDiretor || isRegional) {
      professoresVisiveis = professoresVisiveis.filter((user) => obterUnidadesDoUsuarioNoAno(user, anoLetivo).some((unidade) => unidadeEstaNoEscopo(unidade, unidadesEscopoNormalizadas)));
    } else {
      if (filtroRegional.length > 0) {
        professoresVisiveis = professoresVisiveis.filter((user) => obterUnidadesDoUsuarioNoAno(user, anoLetivo).some((unidade) => filtroRegional.includes(obterRegionalDaLista(unidade, regionais))));
      }
      if (filtroUnidade.length > 0) {
        professoresVisiveis = professoresVisiveis.filter((user) => obterUnidadesDoUsuarioNoAno(user, anoLetivo).some((unidade) => filtroUnidade.some((filtro) => mesmaUnidade(filtro, unidade))));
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
        if (!unidadeSelecionada || !mesmaUnidade(slot.unidade, unidadeSelecionada.nome)) return;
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

    if (unidadeSelecionada) {
      const unidadeDetalhada = Array.from(mapaUnidades.values())
        .find((unidade) => mesmaUnidade(unidade.nome, unidadeSelecionada.nome));
      if (unidadeDetalhada) {
        const checksRepresentados = new Set(unidadeDetalhada.historico.map((registro) => registro.id));
        const professoresPorUid = new Map(users.filter((user) => user.uid).map((user) => [user.uid, user]));
        const professoresPorEmail = new Map(users.filter((user) => user.email).map((user) => [user.email, user]));

        checksValidos.forEach((check) => {
          if (!mesmaUnidade(check.unidade, unidadeDetalhada.nome) || checksRepresentados.has(check.id)) return;
          const turma = String(check.turma || check.serie || "").trim();
          const data = String(check.dataReal || "").slice(0, 10);
          const statusCheck = classificarStatusCheck(check);
          if (!turma || !data || !statusCheck) return;

          const professor = professoresPorUid.get(check.professorUid) || professoresPorEmail.get(check.professorEmail);
          unidadeDetalhada.historico.push({
            id: check.id,
            tipo: check.tipo || "aula",
            status: statusCheck === "justificadas" ? "justificado" : statusCheck === "concluidas" ? "realizado" : "pendente",
            unidade: check.unidade,
            data,
            dataFormatada: formatarData(data),
            turma,
            responsavel: professor?.nome || "",
            responsavelUid: check.professorUid,
            observacao: check.observacao || "",
            justificativa: check.justificativa || "",
            motivo: check.motivo || "",
            descricao: check.descricao || "",
            comentario: check.comentario || "",
            comentarios: check.comentarios || "",
          });
          checksRepresentados.add(check.id);
        });
      }
    }

    const porUnidade = Array.from(mapaUnidades.values());
    porUnidade.forEach((unidade) => {
      unidade.turmas.sort((a, b) => a.localeCompare(b, "pt-BR"));
      unidade.historico.sort((a, b) => b.data.localeCompare(a.data));
    });
    porUnidade.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

    return { total, porUnidade };
  }, [tourDemo, checks, users, calendarios, excecoesCalendario, regionais, unidadesCadastradas, filtroRegional, filtroUnidade, filtroPeriodo, mesFiltro, dataInicioCustom, dataFimCustom, isDiretor, isRegional, unidadesEscopoNormalizadas, carregando, unidadeSelecionada]);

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

  const rankingProfessores = useMemo(() => {
    if (tourDemo) return RANKING_TOUR;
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
      const turmasDoAno = obterValorPorAno(professor.turmasPorAno, anoLetivo, professor.turmas || "");
      if (obterUnidadesDoUsuarioNoAno(professor, anoLetivo).length > 0 && !usuarioPossuiUnidade(professor, unidade, anoLetivo) && !Object.keys(parseTurmasPorUnidade(turmasDoAno) || {}).some((item) => mesmaUnidade(item, unidade))) return;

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
  }, [tourDemo, checks, users, filtroPeriodo, mesFiltro, dataInicioCustom, dataFimCustom, filtroRegional, filtroUnidade, regionais, isDiretor, isRegional, unidadesEscopoNormalizadas, carregando]);

  const totalGeral = dadosFiltrados.total.concluidas + dadosFiltrados.total.pendentes + dadosFiltrados.total.justificadas;
  const percentualConcluidas = totalGeral > 0 ? Math.round((dadosFiltrados.total.concluidas / totalGeral) * 100) : 0;
  const percentualConcluidasExato = totalGeral > 0 ? (dadosFiltrados.total.concluidas / totalGeral) * 100 : 0;
  const percentualPendentesExato = totalGeral > 0 ? (dadosFiltrados.total.pendentes / totalGeral) * 100 : 0;
  const gradienteRegistros = totalGeral > 0
    ? `conic-gradient(#111827 0% ${percentualConcluidasExato}%, #ef4444 ${percentualConcluidasExato}% ${percentualConcluidasExato + percentualPendentesExato}%, #f59e0b ${percentualConcluidasExato + percentualPendentesExato}% 100%)`
    : "#e5e7eb";
  
  const alternarSecao = (secao) => setSecoesVisiveis((atual) => ({ ...atual, [secao]: !atual[secao] }));
  const atualizarVisibilidadeRanking = (event) => {
    const visivel = event.target.checked;
    setSecoesVisiveis((atual) => ({ ...atual, ranking: visivel }));
    if (visivel && tourDemo) onTourInteraction?.("overview");
  };

  const abrirSeletorUnidades = () => {
    setSeletorUnidadesAberto(true);
    setErroUnidades("");
    try {
      if (tourDemo) {
        setUnidadesDisponiveis(DADOS_TOUR_OVERVIEW.porUnidade.map((unidade) => ({
          id: unidade.nome,
          nome: unidade.nome,
          regional: unidade.regional || "",
        })));
        return;
      }

      const unidadesPorChave = new Map();
      const adicionarUnidade = (valor) => {
        const nome = String(valor || "").trim();
        const chave = normalizarTexto(nome);
        if (!chave || unidadesPorChave.has(chave)) return;
        const regional = obterRegionalDaLista(nome, regionais);
        unidadesPorChave.set(chave, {
          id: nome,
          nome,
          regional: regional === "Não atribuído" ? "" : regional,
        });
      };
      if (isDiretor || isRegional) unidadesEscopoNormalizadas.forEach(adicionarUnidade);
      users.forEach((usuario) => {
        obterUnidadesDoUsuarioNoAno(usuario, obterAnoLetivoAtual()).forEach(adicionarUnidade);
      });
      checks.forEach((check) => adicionarUnidade(check.unidade));
      const unidades = [...unidadesPorChave.values()]
        .filter((unidade) => !(isDiretor || isRegional) || unidadeEstaNoEscopo(unidade.nome, unidadesEscopoNormalizadas))
        .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
      setUnidadesDisponiveis(unidades);
    } catch (error) {
      console.error("Erro ao carregar a lista de unidades para seleção:", error);
      setErroUnidades("Não foi possível carregar a lista de unidades.");
    }
  };

  const selecionarUnidade = (unidade) => {
    setSeletorUnidadesAberto(false);
    const unidadeInicial = { ...unidade, c: 0, p: 0, j: 0, turmas: [], historico: [] };
    setCarregandoDetalhesUnidade(!tourDemo);
    setErroDetalhesUnidade("");
    setUnidadeSelecionada(unidadeInicial);
    setUnidadesCadastradas([unidadeInicial]);
    setFiltroUnidade([unidade.nome]);
  };

  const fecharUnidade = () => {
    setUnidadeSelecionada(null);
    setFiltroUnidade([]);
    setSecoesVisiveis({ resumo: false, unidades: false, ranking: false });
    setUnidadesCadastradas([]);
    setCarregandoDetalhesUnidade(false);
    setErroDetalhesUnidade("");
  };
  const unidadeSelecionadaDetalhes = unidadeSelecionada
    ? dadosFiltrados.porUnidade.find((item) => mesmaUnidade(item.nome, unidadeSelecionada.nome)) || unidadeSelecionada
    : null;
  const dadosDisponiveis = !carregando;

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
          unidade={unidadeSelecionadaDetalhes}
          onClose={fecharUnidade}
          visivel={secoesVisiveis.unidades}
          onAlternarVisibilidade={() => alternarSecao("unidades")}
          carregando={carregando || carregandoDetalhesUnidade}
          erro={erroDetalhesUnidade || erroChecks}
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

                {unidadeSelecionada && unidadesEscopo?.length > 0 && (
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
          <button
            type="button"
            onClick={abrirSeletorUnidades}
            className="inline-flex items-center gap-2 rounded-lg bg-black px-4 py-2 text-sm font-semibold text-white transition hover:bg-gray-800"
          >
            <Building2 size={15} />
            {isDiretor && !tourDemo ? "Minha unidade" : isRegional ? "Selecionar unidade atribuída" : "Selecionar unidade"}
            <ChevronDown size={14} className="opacity-70" />
          </button>
        </div>

       
      </div>

      {/* GRÁFICOS lado a lado */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
        
        {/* Card: Performance */}
        <div className="bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden flex flex-col">
          <div className="flex items-center justify-between border-b border-gray-100 bg-gray-50/50 p-4">
            <h3 className="text-sm font-semibold text-gray-800">Performance</h3>
            <button
              type="button"
              onClick={() => setEstatisticasVisiveis((atual) => ({ ...atual, performance: !atual.performance }))}
              aria-label={estatisticasVisiveis.performance ? "Ocultar performance" : "Exibir performance"}
              aria-pressed={estatisticasVisiveis.performance}
              className="rounded-lg p-2 text-gray-500 transition hover:bg-white hover:text-gray-900"
            >
              {estatisticasVisiveis.performance ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
          <div className="p-6 flex flex-col items-center justify-center flex-1">
             <div className="text-center">
                <p className="text-5xl font-extrabold tracking-tighter text-gray-900">{dadosDisponiveis && estatisticasVisiveis.performance ? `${percentualConcluidas}%` : "•••"}</p>
                <p className="text-sm font-medium text-gray-500 mt-2">Média de Conclusão</p>
             </div>
          </div>
        </div>

        {/* Card: Events (Rosca) */}
        <div className="bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden flex flex-col">
          <div className="border-b border-gray-100 p-4 bg-gray-50/50 flex items-center gap-1.5">
            <h3 className="text-sm font-semibold text-gray-800">Total de Registros</h3>
            <Info size={14} className="text-gray-400" />
            <button
              type="button"
              onClick={() => setEstatisticasVisiveis((atual) => ({ ...atual, registros: !atual.registros }))}
              aria-label={estatisticasVisiveis.registros ? "Ocultar estatísticas de registros" : "Exibir estatísticas de registros"}
              aria-pressed={estatisticasVisiveis.registros}
              className="ml-auto rounded-lg p-2 text-gray-500 transition hover:bg-white hover:text-gray-900"
            >
              {estatisticasVisiveis.registros ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
          <div className="p-6 flex flex-col items-center justify-center flex-1">
            <div
              role={dadosDisponiveis && estatisticasVisiveis.registros ? "img" : undefined}
              aria-label={dadosDisponiveis && estatisticasVisiveis.registros ? `Total ${totalGeral} checks: ${dadosFiltrados.total.concluidas} concluídas, ${dadosFiltrados.total.pendentes} pendentes e ${dadosFiltrados.total.justificadas} justificadas` : undefined}
              className="relative flex h-40 w-40 items-center justify-center rounded-full p-5"
              style={{ background: dadosDisponiveis && estatisticasVisiveis.registros ? gradienteRegistros : "conic-gradient(#e5e7eb 0% 100%)" }}
            >
              <div className="flex h-full w-full flex-col items-center justify-center rounded-full bg-white text-center">
                <span className="block text-2xl font-bold text-gray-900">{dadosDisponiveis && estatisticasVisiveis.registros ? totalGeral : "•••"}</span>
                <span className="block text-[10px] text-gray-500">Total de checks</span>
                <span className="mt-1 block text-xs font-semibold text-gray-700">{dadosDisponiveis && estatisticasVisiveis.registros ? `${percentualConcluidas}% concluídos` : "•••"}</span>
              </div>
            </div>
            <div className="mt-5 grid w-full max-w-md grid-cols-3 gap-2 text-center">
              <div className="min-w-0">
                <span className="mx-auto mb-1 block h-2.5 w-2.5 rounded-full bg-gray-900" />
                <p className="text-[10px] font-medium text-gray-500">Concluídas</p>
                <p className="text-sm font-bold tabular-nums text-gray-900">{dadosDisponiveis && estatisticasVisiveis.registros ? dadosFiltrados.total.concluidas : "•••"}</p>
              </div>
              <div className="min-w-0">
                <span className="mx-auto mb-1 block h-2.5 w-2.5 rounded-full bg-red-500" />
                <p className="text-[10px] font-medium text-gray-500">Pendentes</p>
                <p className="text-sm font-bold tabular-nums text-gray-900">{dadosDisponiveis && estatisticasVisiveis.registros ? dadosFiltrados.total.pendentes : "•••"}</p>
              </div>
              <div className="min-w-0">
                <span className="mx-auto mb-1 block h-2.5 w-2.5 rounded-full bg-amber-500" />
                <p className="text-[10px] font-medium text-gray-500">Justificadas</p>
                <p className="text-sm font-bold tabular-nums text-gray-900">{dadosDisponiveis && estatisticasVisiveis.registros ? dadosFiltrados.total.justificadas : "•••"}</p>
              </div>
            </div>
          </div>
        </div>

      </div>

      {/* SEÇÕES DETALHADAS */}
      <div className="mb-3 flex justify-end">
        <label htmlFor="exibir-ranking-professores" className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-gray-500 hover:text-gray-800">
          <input
            id="exibir-ranking-professores"
            type="checkbox"
            checked={secoesVisiveis.ranking}
            onChange={atualizarVisibilidadeRanking}
            data-tour-target={tourDemo ? "overview-ranking-toggle" : undefined}
            className="h-3.5 w-3.5 accent-black"
          />
          Exibir ranking de professores?
        </label>
      </div>
      {secoesVisiveis.ranking && <div className="space-y-8">
        <OverviewTeacherRanking
          professores={rankingProfessores}
          unidades={dadosFiltrados.porUnidade.map((unidade) => unidade.nome)}
          carregando={carregando}
        />
      </div>}
      </div>
      )}

      {seletorUnidadesAberto && !unidadeSelecionada && (
        <BottomSheetShell
          title="Escolha uma unidade"
          description="Os dados detalhados serão carregados após a seleção."
          icon={Building2}
          onClose={() => setSeletorUnidadesAberto(false)}
          maxWidth="max-w-lg"
          contentClassName="px-4 py-4"
        >
              {carregando ? (
                <p className="py-8 text-center text-sm text-gray-500" role="status">Carregando os dados usados nas métricas...</p>
              ) : erroUnidades || erroChecks ? (
                <p className="rounded-xl bg-rose-50 p-4 text-sm text-rose-700" role="alert">{erroUnidades || erroChecks}</p>
              ) : unidadesDisponiveis.length ? (
                <div className="space-y-2">
                  {unidadesDisponiveis.map((unidade) => (
                    <button
                      type="button"
                      key={unidade.id}
                      onClick={() => selecionarUnidade(unidade)}
                      className="flex w-full items-center gap-3 rounded-xl border border-gray-200 px-4 py-3 text-left text-sm font-semibold text-gray-800 transition hover:border-gray-400 hover:bg-gray-50"
                    >
                      <Building2 size={16} className="text-gray-400" />
                      <span>{unidade.nome}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="py-8 text-center text-sm text-gray-500">Nenhuma unidade disponível no seu escopo.</p>
              )}
        </BottomSheetShell>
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

export default function AdminOverview({ tourDemo = false, onTourInteraction, cargoUsuario, ...props }) {
  return (
    <AdminOverviewLive
      tourDemo={tourDemo}
      onTourInteraction={onTourInteraction}
      cargoUsuario={cargoUsuario}
      {...props}
    />
  );
}