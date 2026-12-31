import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import {
  ChevronLeft, ChevronRight, Search, Trash2, Upload, CheckCircle2,
  Layers, Eye, Pencil
} from "lucide-react";

import {
  collection, addDoc, doc, getDoc, updateDoc, deleteDoc, serverTimestamp,
  writeBatch, query, onSnapshot, getDocs, where, documentId, limit, orderBy, startAfter, deleteField,
} from "firebase/firestore";

import { onAuthStateChanged } from "firebase/auth";
import * as XLSX from "xlsx";
import { db, auth } from "../../services/firebase";
import { getCachedData, invalidarCachePorPrefixo, loadCachedData, saveCachedData } from "../../services/cache/cacheService";
import { useTurmas } from "../../hooks/useTurmas";
import { useUnidades } from "../../hooks/useUnidades";
import { useSegmentos } from "../../hooks/useSegmentos";
import { invalidarCacheDadosCadastroPublicos } from "../../hooks/useDadosCadastroPublicos";
import { permitirAcaoLocal } from "../../utils/actionRateLimit";
import { useMaterias } from "../../hooks/useMaterias";
import { useFirestorePagination } from "../../hooks/useFirestorePagination";
import { confirmarAcao } from "../ConfirmSheetProvider";
import { proximaImagemDashboard } from "./dashboardImages";

import CadastrarUsuario from "./users/CadastrarUsuario";
import SyncModal from "./config/SyncModal";
import MateriasModal from "./config/MateriasModal";
import BottomSheetShell from "./BottomSheetShell";
import {
  atualizarSincronismo,
  obterGuiasSincronismo,
  removerSincronismo,
} from "../../services/sincronismos";
import { removerMateria } from "../../services/materias";
import { MAIS_MENU_OPTIONS, obterMaisOpcoes } from "./maisOptions";
import { filtrarRegistrosPorAno, obterAnoLetivoAtual } from "../../utils/anoLetivo";
import { normalizarUnidadeParaBusca } from "../../utils/turmas";
import { useAnosLetivos } from "../../hooks/useAnosLetivos";

const TURNOS = ["M", "T"];

const TELAS_RELACIONADAS = {
  materia: { tela: "r-materia", label: "Ver e editar matérias" },
  "r-materia": { tela: "materia", label: "Cadastrar matéria" },
  sincronismo: { tela: "r-sincronismo", label: "Ver e editar sincronismos" },
  "r-sincronismo": { tela: "sincronismo", label: "Cadastrar sincronismo" },
  turma: { tela: "r-turma", label: "Ver e editar turmas" },
  "turmas-excel": { tela: "r-turma", label: "Ver e editar turmas" },
  "r-turma": { tela: "turma", label: "Cadastrar turma" },
  unidade: { tela: "r-unidade", label: "Ver e editar unidades" },
  "r-unidade": { tela: "unidade", label: "Cadastrar unidade" },
  calendario: { tela: "r-calendario", label: "Ver e editar calendários" },
  "r-calendario": { tela: "calendario", label: "Cadastrar calendário" },
  excecao: { tela: "r-excecao", label: "Ver e editar exceções" },
  "r-excecao": { tela: "excecao", label: "Cadastrar exceção" },
  segmento: { tela: "r-segmento", label: "Ver e editar segmentos" },
  "r-segmento": { tela: "segmento", label: "Cadastrar segmento" },
  usuario: { tela: "r-usuario", label: "Ver e editar usuários" },
  "r-usuario": { tela: "usuario", label: "Cadastrar usuário" },
};

const field =
  "min-h-12 w-full rounded-xl border border-gray-200 bg-[#f7f7f7] px-4 py-3 text-sm text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-gray-400 focus:bg-white focus:ring-2 focus:ring-gray-100";
const btnPrimary =
  "flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#111] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-50";

/* ---------- helpers ---------- */

function normalizarNome(nome) {
  const v = nome.trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR");
  return v.charAt(0).toLocaleUpperCase("pt-BR") + v.slice(1);
}

function normalizarSegmento(nome) {
  return String(nome || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleLowerCase("pt-BR");
}

function normalizarListaCampo(valor) {
  if (Array.isArray(valor)) return valor.map((item) => String(item).trim()).filter(Boolean);
  if (typeof valor === "string") return valor.split(",").map((item) => item.trim()).filter(Boolean);
  return [];
}

function segmentoEhGlobal(segmento) {
  const unidades = normalizarListaCampo(segmento.unidades);
  return segmento.todasUnidades === true
    || (segmento.todasUnidades !== false && unidades.length === 0);
}

function segmentoDisponivelNaUnidade(segmento, unidade) {
  const unidades = normalizarListaCampo(segmento.unidades);
  if (segmentoEhGlobal(segmento)) {
    return !normalizarListaCampo(segmento.unidadesExcluidas).some((item) =>
      normalizarUnidadeParaBusca(item) === normalizarUnidadeParaBusca(unidade)
    );
  }
  return unidades.some((item) =>
    normalizarUnidadeParaBusca(item) === normalizarUnidadeParaBusca(unidade)
  );
}

function normalizarCargos(perfil) {
  if (!perfil) return [];
  const s = new Set();
  if (Array.isArray(perfil.cargos)) perfil.cargos.forEach((c) => c && s.add(String(c).toLowerCase()));
  if (typeof perfil.cargo === "string") s.add(perfil.cargo.toLowerCase());
  return Array.from(s);
}

function normalizarUnidadesComando(perfil) {
  if (!perfil) return [];
  const l = perfil.unidadesComando;
  if (Array.isArray(l)) {
    return l.flatMap((i) => (typeof i === "string" ? i.split(",") : [])).map((i) => i.trim()).filter(Boolean);
  }
  if (typeof l === "string") return l.split(",").map((i) => i.trim()).filter(Boolean);
  return [];
}

function obterUnidadePerfil(perfil) {
  if (!perfil) return "";
  if (typeof perfil.unidade === "string" && perfil.unidade.trim()) {
    return perfil.unidade.trim().split(",")[0].trim();
  }
  if (Array.isArray(perfil.unidade) && perfil.unidade.length) {
    return String(perfil.unidade[0]).trim();
  }
  return "";
}

function pertenceAoEscopo(unidade, escopo) {
  if (!unidade) return false;
  if (!Array.isArray(escopo) || !escopo.length) return false;
  const alvo = normalizarUnidadeParaBusca(unidade);
  return escopo.some((i) => normalizarUnidadeParaBusca(i) === alvo);
}

function unidadeDaExcecao(e) {
  const v = e?.unidade;
  if (v === null || v === undefined || v === "") return null;
  return String(v);
}

function unidadesDoUsuario(u) {
  const v = u?.unidade;
  const lista = Array.isArray(v) ? v : typeof v === "string" ? v.split(",") : [];
  return lista.map((i) => String(i).trim()).filter(Boolean);
}

const fmt = (iso) =>
  iso ? new Date(`${iso}T12:00:00`).toLocaleDateString("pt-BR") : "—";

function mapearUsuarioParaCache(documento) {
  const data = documento.data();
  const criadoEm = data.criadoEm?.toDate?.() || (data.criadoEm instanceof Date ? data.criadoEm : new Date(data.criadoEm || 0));
  return {
    id: documento.id,
    nome: data.nome || "Sem nome",
    email: data.email || "Sem e-mail",
    cargos: Array.isArray(data.cargos) ? data.cargos : data.cargo ? [data.cargo] : ["professor"],
    cargo: data.cargo || "",
    unidade: data.unidade || "",
    unidadesComando: data.unidadesComando || [],
    unidadesInativas: data.unidadesInativas || [],
    turmasInativas: data.turmasInativas || [],
    turmas: data.turmas || "",
    disciplinas: data.disciplinas || [],
    disciplinasVinculadasEm: data.disciplinasVinculadasEm || {},
    vinculosTurmaMateria: data.vinculosTurmaMateria || [],
    series: data.series || "",
    status: data.status || "Ativo",
    loginBloqueado: data.loginBloqueado === true,
    acessoBloqueado: data.acessoBloqueado === true,
    tentativasSenha: Number(data.tentativasSenha || 0),
    criadoEm: data.criadoEm,
    criadoEmMs: Number.isNaN(criadoEm.getTime()) ? 0 : criadoEm.getTime(),
    photoURL: data.photoURL || data.fotoURL || data.photoUrl || data.avatarURL || data.imagem || "",
  };
}

/* ---------- componentes visuais ---------- */

function Label({ children }) {
  return <span className="mb-2 block text-sm font-medium text-gray-700">{children}</span>;
}

function Chip({ ativo, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full px-4 py-2 text-sm font-semibold transition-colors ${
        ativo ? "bg-black text-white" : "bg-gray-100 text-gray-700 hover:bg-gray-200"
      }`}
    >
      {children}
    </button>
  );
}

function ItemLista({ titulo, subtitulo, onClick, excluir, editar, desabilitado, leading }) {
  return (
    <div className="group flex items-center gap-3 border-b border-gray-100 px-3 py-3 transition-colors last:border-b-0 hover:bg-gray-50">
      {leading}
      <button
        type="button"
        onClick={onClick}
        disabled={!onClick}
        className="min-w-0 flex-1 text-left disabled:cursor-default"
      >
        <span className="block whitespace-normal break-words text-sm font-semibold text-gray-900">{titulo}</span>
        {subtitulo && <span className="block truncate text-xs text-gray-500 mt-0.5">{subtitulo}</span>}
      </button>
      {excluir && (
        <button
          type="button"
          onClick={excluir}
          disabled={desabilitado}
          title="Excluir"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-rose-600 hover:bg-rose-50 disabled:opacity-30 transition-colors"
        >
          <Trash2 size={16} />
        </button>
      )}
      {editar && (
        <button
          type="button"
          onClick={editar}
          disabled={desabilitado}
          title="Editar"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-gray-800 hover:bg-gray-100 disabled:opacity-30 transition-colors"
        >
          <Pencil size={16} />
        </button>
      )}
    </div>
  );
}

function Vazio({ children }) {
  return <p className="py-8 text-center text-sm text-gray-400">{children}</p>;
}

function ControlesPaginacaoLista({ loading, error, hasMore, onLoadMore, onRetry }) {
  if (!loading && !error && !hasMore) return null;
  return (
    <div className="flex min-h-12 items-center justify-center py-3 text-xs text-gray-500">
      {error ? (
        <button type="button" onClick={onRetry} className="font-semibold underline">Não carregou. Tentar novamente</button>
      ) : loading ? (
        <span>Carregando…</span>
      ) : (
        <button type="button" onClick={onLoadMore} className="font-semibold underline">Carregar mais</button>
      )}
    </div>
  );
}

function AcaoRelacionada({ acao, onClick }) {
  if (!acao) return null;
  return (
    <button type="button" onClick={onClick} className="inline-flex min-h-10 items-center justify-center rounded-xl border border-gray-200 px-4 py-2 text-sm font-medium text-gray-700 transition hover:bg-gray-50 hover:text-gray-900">
      {acao.label}
    </button>
  );
}

/* ---------- COMPONENTE PRINCIPAL ---------- */

export default function MaisModal({
  onClose, onNavigate, onScreenChange, perfilAtivo: perfilDoPai, unidadesEscopo, onUsuarioCadastrado, inline = false, initialTela = null, initialMode = "adicionar",
}) {
  const anoAtual = obterAnoLetivoAtual();
  const { anosLetivos, carregandoAnos, erroAnos } = useAnosLetivos();
  const [anoLetivo, setAnoLetivo] = useState(anoAtual);
  const [tela, setTela] = useState(initialTela);
  const [anoTurmasLista, setAnoTurmasLista] = useState("");
  const [unidadeTurmasLista, setUnidadeTurmasLista] = useState("");
  const [paginaSegmentos, setPaginaSegmentos] = useState(1);
  const [paginaUnidades, setPaginaUnidades] = useState(1);
  useEffect(() => {
    if (carregandoAnos) return;
    setAnoLetivo((atual) => anosLetivos.includes(atual)
      ? atual
      : anosLetivos.includes(anoAtual)
        ? anoAtual
        : anosLetivos[anosLetivos.length - 1] || "");
    setAnoTurmasLista((atual) => atual && anosLetivos.includes(atual) ? atual : "");
  }, [carregandoAnos, anosLetivos, anoAtual]);
  const [limiteTurmasListaState, setLimiteTurmasListaState] = useState({ chave: "", valor: 10 });
  const chaveTurmasLista = `${anoTurmasLista}:${unidadeTurmasLista}`;
  const limiteTurmasLista = limiteTurmasListaState.chave === chaveTurmasLista
    ? limiteTurmasListaState.valor
    : 10;
  const [unidExc, setUnidExc] = useState("");
  const [calSelId, setCalSelId] = useState(null);
  const [excecao, setExcecao] = useState({
    dataInicio: "", dataFim: "", motivo: "", tipo: "todas", serie: "", turma: "",
  });
  const [editor, setEditor] = useState(null);
  const [valoresEditor, setValoresEditor] = useState({});
  const carregaTurmas = tela === "excecao" && excecao.tipo === "turma" && Boolean(unidExc && unidExc !== "Todas");
  const carregaUnidades = ["turma", "unidade", "segmento", "r-segmento", "turmas-excel", "regional"].includes(tela)
    || (tela === "excecao" && Boolean(calSelId))
    || (tela === "r-turma" && Boolean(anoTurmasLista))
    || (tela === "r-sincronismo" && editor?.tipo === "sincronismo");
  const carregaSegmentos = ["turma", "segmento", "turmas-excel"].includes(tela)
    || (tela === "excecao" && excecao.tipo === "serie" && Boolean(unidExc && unidExc !== "Todas"))
    || (tela === "r-unidade" && editor?.tipo === "unidade");
  const anoLetivoValido = anosLetivos.includes(anoLetivo);
  const { todas: turmas = [] } = useTurmas({ enabled: carregaTurmas && anoLetivoValido, anoLetivo, unidade: unidExc });
  const { todasUnidades = [], criarUnidade, carregando: carregandoUnidadesCadastro } = useUnidades({ enabled: carregaUnidades && anoLetivoValido, anoLetivo });
  const {
    segmentos: segmentosCarregados,
    carregando: carregandoSegmentosEdicao,
    erro: erroSegmentosEdicao,
    criarSegmento,
    excluirSegmento,
    renomearSegmento,
  } = useSegmentos({ enabled: carregaSegmentos && anoLetivoValido, anoLetivo });
  useEffect(() => {
    if (
      editor?.tipo !== "unidade"
      || editor.segmentosInicializados
      || carregandoSegmentosEdicao
      || erroSegmentosEdicao
    ) return;
    const segmentosLegados = new Set(normalizarListaCampo(editor.unidade.segmentos));
    const segmentosDisponiveis = segmentosCarregados
      .filter((segmento) => segmentoDisponivelNaUnidade(segmento, editor.unidade.nome)
        || (!segmentoEhGlobal(segmento) && segmentosLegados.has(segmento.id)))
      .map((segmento) => segmento.id);
    setEditor((atual) => atual?.tipo === "unidade" && !atual.segmentosInicializados
      ? { ...atual, segmentos: segmentosDisponiveis, segmentosInicializados: true }
      : atual);
  }, [editor, carregandoSegmentosEdicao, erroSegmentosEdicao, segmentosCarregados]);
  const collectionDaLista = ({
    "r-turma": "turmas_escolares",
    "r-unidade": "unidades_db",
    "r-segmento": "segmentos_db",
    "r-materia": "materias_db",
    "r-calendario": "calendarios",
    "excecao": "calendarios",
    "r-excecao": "calendarios",
    "r-sincronismo": "sincronismos",
    "ver-sincronismo": "sincronismos",
  })[tela];
  const prefixoCacheLista = collectionDaLista === "sincronismos"
    ? "calplan:"
    : `${collectionDaLista || ""}:`;
  const cacheUidLista = collectionDaLista === "calendarios" || collectionDaLista === "unidades_db"
    || collectionDaLista === "segmentos_db" || collectionDaLista === "materias_db" || collectionDaLista === "sincronismos"
    ? "public"
    : auth.currentUser?.uid;
  const cacheKeyLista = `${tela}:${anoLetivo}`;
  const listaHabilitada = tela !== "r-turma" || Boolean(anosLetivos.includes(anoTurmasLista) && unidadeTurmasLista);
  const {
    items: itensListaPaginada,
    loading: carregandoListaPaginada,
    error: erroListaPaginada,
    hasMore: temMaisItensListaPaginada,
    loadMore: carregarMaisItensListaPaginada,
    reload: recarregarListaPaginada,
  } = useFirestorePagination({
    uid: cacheUidLista,
    enabled: Boolean(collectionDaLista && auth.currentUser?.uid && listaHabilitada),
    collectionName: collectionDaLista,
    cachePrefix: prefixoCacheLista,
    cacheKey: tela === "r-turma"
      ? "catalogo"
      : `mais:${cacheKeyLista}`,
  });
  const { materias: materiasCarregadas, carregandoMaterias: carregandoMateriasBase } = useMaterias({
    enabled: false,
    anoLetivo,
  });
  const materias = tela === "r-materia"
    ? filtrarRegistrosPorAno(itensListaPaginada, anoLetivo)
      .filter((item) => item.id !== "__catalog__" && item.ativa !== false)
      .map((item) => ({ id: item.id, key: item.key || item.id, ...item }))
    : materiasCarregadas;
  const carregandoMaterias = tela === "r-materia" ? carregandoListaPaginada : carregandoMateriasBase;
  const segmentos = tela === "r-segmento"
    ? filtrarRegistrosPorAno(itensListaPaginada, anoLetivo).map((item) => ({ id: item.id, ...item }))
    : segmentosCarregados;
  const segmentosDaPagina = filtrarRegistrosPorAno(
    itensListaPaginada.slice((paginaSegmentos - 1) * 10, paginaSegmentos * 10),
    anoLetivo
  ).map((item) => ({ id: item.id, ...item }));
  const [perfilFallback, setPerfilFallback] = useState(null);
  const [perfilFallbackCarregando, setPerfilFallbackCarregando] = useState(!perfilDoPai);
  const perfilAtivo = perfilDoPai || perfilFallback;
  const perfilCarregando = !perfilDoPai && perfilFallbackCarregando;

  useEffect(() => {
    if (perfilDoPai) return undefined;
    let ativo = true;
    const unsub = onAuthStateChanged(auth, async (u) => {
      if (!u) {
        if (ativo) { setPerfilFallback(null); setPerfilFallbackCarregando(false); }
        return;
      }
      try {
        const snap = await getDoc(doc(db, "users", u.uid));
        if (ativo) setPerfilFallback(snap.exists() ? { id: snap.id, ...snap.data() } : null);
      } catch (e) {
        console.error("Erro ao carregar perfil:", e);
        if (ativo) setPerfilFallback(null);
      } finally {
        if (ativo) setPerfilFallbackCarregando(false);
      }
    });
    return () => { ativo = false; unsub(); };
  }, [perfilDoPai]);

  const cargos = useMemo(() => normalizarCargos(perfilAtivo), [perfilAtivo]);
  const ehAdmin = cargos.includes("admin") || cargos.includes("administrador");
  const ehNucleo = cargos.includes("nucleo");
  const ehRegional = cargos.includes("regional");
  const ehDirecao = cargos.includes("diretor") || cargos.includes("direcao") || cargos.includes("coordenador");

  const adminNucleo = ehAdmin || ehNucleo;
  const gerente = adminNucleo || ehRegional || ehDirecao;
  const podeTurma = adminNucleo || ehRegional;
  const filtrosRegionais = useMemo(() => [where("cargos", "array-contains", "regional")], []);
  const regionaisPaginados = useFirestorePagination({
    uid: auth.currentUser?.uid,
    enabled: tela === "regional" && adminNucleo && Boolean(auth.currentUser?.uid),
    collectionName: "users",
    cachePrefix: "users:",
    cacheKey: `mais:regionais:${anoLetivo}`,
    constraints: filtrosRegionais,
  });

  const unidadesComando = useMemo(() => normalizarUnidadesComando(perfilAtivo), [perfilAtivo]);
  const unidadesDireção = useMemo(() => unidadesDoUsuario(perfilAtivo), [perfilAtivo]);
  const unidadePerfil = useMemo(() => obterUnidadePerfil(perfilAtivo), [perfilAtivo]);

  const unidadesDoCard = tela === "excecao"
    ? adminNucleo
      ? todasUnidades
      : ehRegional
        ? unidadesComando
        : ehDirecao
          ? unidadesDireção
          : []
    : collectionDaLista === "unidades_db"
      ? filtrarRegistrosPorAno(itensListaPaginada, anoLetivo).map((item) => item.nome).filter(Boolean)
      : todasUnidades;
  const unidadesPermitidas = useMemo(() => {
    if (adminNucleo) return unidadesDoCard;
    if (ehRegional) return unidadesDoCard.filter((u) => pertenceAoEscopo(u, unidadesComando));
    if (ehDirecao) return unidadesDoCard.filter((u) => pertenceAoEscopo(u, unidadesDireção));
    return [];
  }, [unidadesDoCard, adminNucleo, ehRegional, ehDirecao, unidadesComando, unidadesDireção]);

  const turmasPermitidas = useMemo(() => {
    if (adminNucleo) return turmas;
    return turmas.filter((t) => pertenceAoEscopo(t.unidade, unidadesPermitidas));
  }, [turmas, adminNucleo, unidadesPermitidas]);

  const [modo] = useState(initialMode);
  useEffect(() => {
    onScreenChange?.();
  }, [tela, onScreenChange]);
  const [erro, setErro] = useState("");
  const [sucesso, setSucesso] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [busca, setBusca] = useState("");
  useEffect(() => {
    setPaginaSegmentos(1);
    setPaginaUnidades(1);
    setPaginaSincronismos(1);
  }, [tela, anoLetivo, busca]);
  const [anoSincronismoFiltro, setAnoSincronismoFiltro] = useState("");
  const [filtroUnidadesSincronismo, setFiltroUnidadesSincronismo] = useState("todos");
  const [paginaSincronismos, setPaginaSincronismos] = useState(1);
  const [excecoesSelecionadas, setExcecoesSelecionadas] = useState(() => new Set());
  const [unidadeExpandida, setUnidadeExpandida] = useState(null);
  const [limiteTurmasUnidadeState, setLimiteTurmasUnidadeState] = useState({ chave: "", valor: 10 });
  const chaveTurmasUnidade = `${anoLetivo}:${unidadeExpandida || ""}`;
  const limiteTurmasUnidade = limiteTurmasUnidadeState.chave === chaveTurmasUnidade
    ? limiteTurmasUnidadeState.valor
    : 10;
  const {
    items: itensTurmasUnidade,
    loading: carregandoTurmasUnidade,
    error: erroTurmasUnidade,
    hasMore: temMaisTurmasUnidade,
    loadMore: carregarMaisTurmasUnidade,
    reload: recarregarTurmasUnidade,
  } = useFirestorePagination({
    uid: auth.currentUser?.uid,
    enabled: tela === "r-unidade" && Boolean(anoLetivoValido && unidadeExpandida && auth.currentUser?.uid),
    collectionName: "turmas_escolares",
    cachePrefix: "turmas_escolares:",
    cacheKey: "catalogo",
  });
  const turmasUnidade = useMemo(
    () => filtrarRegistrosPorAno(itensTurmasUnidade, anoLetivo)
      .filter((item) => item.ativo !== false)
      .filter((item) => normalizarUnidadeParaBusca(item.unidade) === normalizarUnidadeParaBusca(unidadeExpandida)),
    [itensTurmasUnidade, anoLetivo, unidadeExpandida]
  );
  const turmasUnidadeVisiveis = turmasUnidade.slice(0, limiteTurmasUnidade);
  useEffect(() => {
    if (
      tela === "r-unidade" && unidadeExpandida && !carregandoTurmasUnidade
      && temMaisTurmasUnidade && turmasUnidade.length < limiteTurmasUnidade
      && itensTurmasUnidade.length > 0
    ) {
      carregarMaisTurmasUnidade();
    }
  }, [
    tela, unidadeExpandida, carregandoTurmasUnidade,
    temMaisTurmasUnidade, itensTurmasUnidade.length,
    carregarMaisTurmasUnidade, turmasUnidade.length, limiteTurmasUnidade,
  ]);
  const carregarProximoLoteTurmasUnidade = () => {
    setLimiteTurmasUnidadeState((atual) => ({
      chave: chaveTurmasUnidade,
      valor: (atual.chave === chaveTurmasUnidade ? atual.valor : 10) + 10,
    }));
  };
  const [novoSegmento, setNovoSegmento] = useState("");
  const [novaUnidadeNome, setNovaUnidadeNome] = useState("");
  const [novaTurma, setNovaTurma] = useState({ unidade: "", serie: "", turno: "M", turma: "" });
  const [novoCal, setNovoCal] = useState({ nome: "", inicio: "", fim: "" });

  const fileInputRef = useRef(null);
  const scrollRef = useRef(null);
  const [csvData, setCsvData] = useState([]);
  const [csvErros, setCsvErros] = useState([]);
  const [csvIgnoradas, setCsvIgnoradas] = useState([]);
  const regionais = regionaisPaginados.items.map((item) => ({
    id: item.id,
    nome: item.nome || "Sem nome",
    email: item.email || "",
    unidadesComando: item.unidadesComando || [],
  }));
  const [regSel, setRegSel] = useState(null);
  const [unidadesTemp, setUnidadesTemp] = useState([]);

  const [usuarios, setUsuarios] = useState([]);
  const usuariosRef = useRef([]);
  const [carregandoMaisUsuarios, setCarregandoMaisUsuarios] = useState(false);
  const [temMaisUsuarios, setTemMaisUsuarios] = useState(true);
  const metadataUsuariosRef = useRef({});
  const carregandoUsuariosRef = useRef(false);
  const sentinelaUsuariosRef = useRef(null);

  const carregarPaginaUsuarios = useCallback(async (primeiraPagina = false) => {
    const uid = auth.currentUser?.uid;
    if (!uid || carregandoUsuariosRef.current || (!primeiraPagina && metadataUsuariosRef.current.hasMore === false)) return;
    carregandoUsuariosRef.current = true;
    setCarregandoMaisUsuarios(true);
    try {
      const cursor = primeiraPagina ? null : metadataUsuariosRef.current.lastDocumentId;
      const snapshot = await getDocs(query(
        collection(db, "users"),
        orderBy(documentId()),
        ...(cursor ? [startAfter(cursor)] : []),
        limit(10)
      ));
      const porId = new Map(usuariosRef.current.map((usuario) => [usuario.id, usuario]));
      snapshot.docs.forEach((item) => porId.set(item.id, mapearUsuarioParaCache(item)));
      const lista = [...porId.values()];
      usuariosRef.current = lista;
      setUsuarios(lista);
      metadataUsuariosRef.current = {
        ...metadataUsuariosRef.current,
        lastDocumentId: snapshot.docs[snapshot.docs.length - 1]?.id || cursor || null,
        hasMore: snapshot.size === 10,
      };
      setTemMaisUsuarios(metadataUsuariosRef.current.hasMore);
      await saveCachedData(uid, "users:directory", lista, metadataUsuariosRef.current);
    } catch (error) {
      console.error("Erro ao carregar a próxima página de usuários:", error);
      setErro("Não foi possível carregar mais usuários.");
    } finally {
      carregandoUsuariosRef.current = false;
      setCarregandoMaisUsuarios(false);
    }
  }, []);

  useEffect(() => {
    if (tela !== "r-usuario") return;
    let ativo = true;
    let stopIndex = () => {};
    const uid = auth.currentUser?.uid;
    async function sincronizarUsuarios(revisionAlvo, databaseUpdatedAt = null) {
      let revision = Number(metadataUsuariosRef.current.revision || 0);
      while (ativo && revision < revisionAlvo) {
        const changes = await getDocs(query(
          collection(db, "_sync_changes", "users", "items"),
          where("revision", ">", revision),
          where("revision", "<=", revisionAlvo),
          orderBy("revision", "asc"),
          limit(50)
        ));
        if (changes.empty) break;
        const idsCarregados = new Set(usuariosRef.current.map((usuario) => usuario.id));
        const atualizados = await Promise.all(changes.docs.map(async (change) => {
          const item = change.data();
          if (!idsCarregados.has(item.entityId)) return { id: item.entityId, usuario: null, ignorar: true };
          if (item.deleted) return { id: item.entityId, usuario: null, ignorar: false };
          const usuario = await getDoc(doc(db, "users", item.entityId));
          return { id: item.entityId, usuario: usuario.exists() ? mapearUsuarioParaCache(usuario) : null, ignorar: false };
        }));
        if (!ativo) return;
        const porId = new Map(usuariosRef.current.map((usuario) => [usuario.id, usuario]));
        atualizados.forEach(({ id, usuario, ignorar }) => {
          if (!ignorar) {
            if (usuario) porId.set(id, usuario);
            else porId.delete(id);
          }
        });
        usuariosRef.current = [...porId.values()];
        setUsuarios(usuariosRef.current);
        revision = Number(changes.docs[changes.docs.length - 1].data().revision);
        metadataUsuariosRef.current = { ...metadataUsuariosRef.current, revision, ...(databaseUpdatedAt ? { databaseUpdatedAt } : {}) };
        await saveCachedData(uid, "users:directory", usuariosRef.current, metadataUsuariosRef.current);
      }
      if (ativo && revision < revisionAlvo) {
        metadataUsuariosRef.current = { ...metadataUsuariosRef.current, revision: revisionAlvo, ...(databaseUpdatedAt ? { databaseUpdatedAt } : {}) };
        await saveCachedData(uid, "users:directory", usuariosRef.current, metadataUsuariosRef.current);
      }
    }
    (async () => {
      try {
        if (!uid) return;
        const cached = await getCachedData(uid, "users:directory");
        if (!ativo) return;
        if (cached) {
          metadataUsuariosRef.current = cached.metadata || {};
          const novos = cached.data.slice(0, 10).map((usuario) => ({ ...usuario, criadoEmMs: usuario.criadoEmMs ?? (usuario.criadoEm?.toDate?.().getTime() || 0) }));
          usuariosRef.current = novos;
          setUsuarios(novos);
          metadataUsuariosRef.current = {
            ...metadataUsuariosRef.current,
            lastDocumentId: novos[novos.length - 1]?.id || null,
            hasMore: cached.data.length > novos.length || cached.metadata?.hasMore !== false,
          };
          setTemMaisUsuarios(metadataUsuariosRef.current.hasMore);
        }
        let index = null;
        try {
          index = await getDoc(doc(db, "_sync_indexes", "users"));
        } catch (error) {
          console.error("Erro ao consultar o índice de alterações de usuários:", error);
          if (cached) return;
        }
        if (!ativo) return;
        const revisionAtual = Number(index?.data()?.revision || 0);
        if (cached) {
          if (revisionAtual > Number(metadataUsuariosRef.current.revision || 0)) {
            await sincronizarUsuarios(revisionAtual, index?.data()?.updatedAt);
          }
        } else {
          metadataUsuariosRef.current = { revision: revisionAtual, databaseUpdatedAt: index?.data()?.updatedAt || null };
          usuariosRef.current = [];
          setUsuarios([]);
          setTemMaisUsuarios(true);
          await carregarPaginaUsuarios(true);
        }
        if (!ativo) return;
        stopIndex = onSnapshot(doc(db, "_sync_indexes", "users"), (snapshot) => {
          if (ativo && snapshot.exists() && Number(snapshot.data().revision || 0) > Number(metadataUsuariosRef.current.revision || 0)) {
            sincronizarUsuarios(Number(snapshot.data().revision), snapshot.data().updatedAt).catch((error) => {
              console.error("Erro ao sincronizar alterações de usuários:", error);
              if (ativo) setErro("Não foi possível atualizar a lista de usuários.");
            });
          }
        }, (error) => console.error("Erro ao observar alterações de usuários:", error));
      } catch (e) {
        console.error("Erro ao carregar usuários:", e);
        setErro("Erro ao carregar usuários.");
      }
    })();
    return () => { ativo = false; stopIndex(); };
  }, [tela, carregarPaginaUsuarios]);

  useEffect(() => {
    if (tela !== "r-usuario" || !sentinelaUsuariosRef.current || typeof IntersectionObserver === "undefined") return undefined;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && !busca.trim()) carregarPaginaUsuarios();
    }, { rootMargin: "200px" });
    observer.observe(sentinelaUsuariosRef.current);
    return () => observer.disconnect();
  }, [tela, busca, usuarios.length, temMaisUsuarios, carregandoMaisUsuarios, carregarPaginaUsuarios]);

  const calendariosAtuais = itensListaPaginada.map((item) => ({ id: item.id, ...item }));
  const sincronismosAtuais = itensListaPaginada.map((item) => ({ id: item.id, ...item }));
  useEffect(() => {
    if (carregandoAnos) return;
    const anosDisponiveis = [...new Set([
      ...anosLetivos,
      ...sincronismosAtuais.map((item) => String(item.ano ?? "").trim()).filter(Boolean),
    ])].sort((a, b) => Number(b) - Number(a));
    setAnoSincronismoFiltro((atual) => {
      if (anosDisponiveis.includes(atual)) return atual;
      if (anosDisponiveis.includes(anoAtual)) return anoAtual;
      return anosDisponiveis.find((ano) => Number(ano) <= Number(anoAtual))
        || anosDisponiveis[0]
        || "";
    });
  }, [carregandoAnos, anosLetivos, anoAtual, itensListaPaginada]);
  const calSel = calendariosAtuais.find((c) => c.id === calSelId) || null;
  const unidadesExc = [...unidadesPermitidas, "Todas"];
  const unidadeAtual = unidExc === "Todas" ? "" : unidExc;

  const listaSeriesBase = segmentos;
  const listaSeriesParaUnidade = (unidade) => {
    if (!unidade) return [];
    return [...new Set(listaSeriesBase
      .filter((item) => segmentoDisponivelNaUnidade(item, unidade))
      .map((item) => String(item.nome || "").trim())
      .filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, "pt-BR"));
  };
  const listaSeriesTurma = listaSeriesParaUnidade(novaTurma.unidade);
  const listaSeriesExcecao = listaSeriesParaUnidade(unidadeAtual);

  /* ---------- ações ---------- */
  const limpar = () => {
    setErro(""); setBusca(""); setCalSelId(null); setRegSel(null);
    setEditor(null); setValoresEditor({});
    setAnoSincronismoFiltro(""); setExcecoesSelecionadas(new Set());
    setCsvData([]); setCsvErros([]); setCsvIgnoradas([]); setNovoSegmento("");
  };

  const ir = (id) => {
    limpar(); setSucesso("");
    if (id === "turma") setNovaTurma({ unidade: unidadesPermitidas[0] || "", serie: "", turno: "M", turma: "" });
    if (id === "r-turma") {
      setAnoTurmasLista("");
      setUnidadeTurmasLista("");
    }
    if (id === "unidade") setNovaUnidadeNome("");
    if (id === "calendario") setNovoCal({ nome: "", inicio: "", fim: "" });
    if (id === "excecao") {
      setUnidExc("");
      setExcecao({ dataInicio: "", dataFim: "", motivo: "", tipo: "todas", serie: "", turma: "" });
    }
    setTela(id);
  };

  const voltar = () => { limpar(); setTela(null); };
  const concluir = (msg) => { limpar(); setTela(null); setSucesso(msg); setTimeout(() => setSucesso(""), 3500); };

  const adicionarSegmento = async () => {
    setErro(""); if (!adminNucleo) { setErro("Apenas Admin e Núcleo podem cadastrar segmentos."); return; }
    const nome = normalizarNome(novoSegmento);
    if (!nome) { setErro("Informe o nome do segmento."); return; }
    setSalvando(true);
    try {
      await criarSegmento(nome, { unidades: [], todasUnidades: false, unidadesExcluidas: [] });
      invalidarCacheDadosCadastroPublicos(anoLetivo);
      concluir("Segmento cadastrado com sucesso.");
    }
    catch (e) { console.error(e); setErro(e.message || "Erro ao cadastrar segmento."); }
    finally { setSalvando(false); }
  };

  const handleExcluirSegmento = async (id, nome) => {
    setErro(""); if (!adminNucleo) { setErro("Apenas Admin e Núcleo podem excluir segmentos."); return; }
    if (!(await confirmarAcao({
      title: `Excluir segmento · ${anoLetivo}`,
      message: `Excluir o segmento "${nome}" somente do ano letivo ${anoLetivo}?\n\nOs registros dos anos anteriores não serão alterados.`,
      danger: true,
      confirmLabel: "Excluir deste ano",
    }))) return;
    try {
      await excluirSegmento(id);
      invalidarCacheDadosCadastroPublicos(anoLetivo);
    } catch (e) { console.error(e); setErro("Erro ao excluir segmento."); }
  };

  const adicionarTurma = async () => {
    setErro(""); if (!podeTurma) { setErro("Você não tem permissão para cadastrar turmas."); return; }
    const nome = novaTurma.turma.trim();
    if (!novaTurma.unidade || !novaTurma.serie || !novaTurma.turno || !nome) { setErro("Preencha todos os campos."); return; }
    if (!pertenceAoEscopo(novaTurma.unidade, unidadesPermitidas)) { setErro("Você não tem permissão para cadastrar turmas nessa unidade."); return; }
    setSalvando(true);
    try {
      const snapshot = await getDocs(query(
        collection(db, "turmas_escolares"),
        where("unidade", "==", novaTurma.unidade)
      ));
      const duplicada = filtrarRegistrosPorAno(snapshot.docs, anoLetivo, (item) => item.data())
        .some((item) => String(item.data().turma || "").trim().toLocaleLowerCase("pt-BR") === nome.toLocaleLowerCase("pt-BR"));
      if (duplicada) { setErro("Já existe uma turma com esse nome nessa unidade."); return; }
      await addDoc(collection(db, "turmas_escolares"), {
        unidade: novaTurma.unidade, serie: novaTurma.serie, turno: novaTurma.turno, turma: nome, ativo: true, anoLetivo, criadoEm: serverTimestamp(),
      });
      await invalidarCachePorPrefixo("turmas_escolares:", auth.currentUser?.uid);
      invalidarCacheDadosCadastroPublicos(anoLetivo);
      concluir("Turma cadastrada com sucesso.");
    } catch (e) { console.error(e); setErro("Erro ao cadastrar turma."); } finally { setSalvando(false); }
  };

  const adicionarUnidade = async () => {
    setErro(""); if (!adminNucleo) { setErro("Você não tem permissão para cadastrar unidades."); return; }
    const nome = normalizarNome(novaUnidadeNome);
    if (!nome) { setErro("Informe o nome da unidade."); return; }
    if (todasUnidades.some((u) => u.toLocaleLowerCase("pt-BR") === nome.toLocaleLowerCase("pt-BR"))) { setErro("Essa unidade já está cadastrada."); return; }
    setSalvando(true);
    try {
      const r = await criarUnidade(nome);
      if (!r) { setErro("Não foi possível cadastrar a unidade."); return; }
      invalidarCacheDadosCadastroPublicos(anoLetivo);
      concluir("Unidade cadastrada com sucesso.");
    } catch (e) { console.error(e); setErro("Erro ao cadastrar unidade."); } finally { setSalvando(false); }
  };

  const handleFileUpload = async (event) => {
    const file = event.target.files?.[0]; if (!file) return;
    if (file.size > 10 * 1024 * 1024 || !permitirAcaoLocal("import-class-groups", 3000)) { setCsvData([]); setCsvErros(["Aguarde antes de importar novamente e use um arquivo de até 10 MB."]); event.target.value = ""; return; }
    if (!/\.(xlsx|xls)$/i.test(file.name)) { setCsvData([]); setCsvIgnoradas([]); setCsvErros(["Envie uma planilha Excel .xlsx ou .xls."]); event.target.value = ""; return; }
    try {
      const workbook = XLSX.read(await file.arrayBuffer(), { type: "array" });
      const linhas = XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], { header: 1, defval: "", raw: false });
      if (linhas.length > 5000) throw new Error("A planilha excede o limite de 5 mil linhas.");
      const canon = (value) => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
      const comCabecalho = canon(linhas[0]?.[0]).includes("unidade");
      const inicio = comCabecalho ? 1 : 0;
      const cabecalhoCanonico = (linhas[0] || []).map(canon);
      const indiceTurmas = comCabecalho ? cabecalhoCanonico.findIndex((coluna) => coluna.includes("nome da turma")) : -1;
      const primeiraColunaTurma = indiceTurmas >= 0 ? indiceTurmas : 3;
      const nomesSegmentos = segmentos.map((item) => item.nome);
      const dados = []; const erros = []; const ignoradas = [];
      linhas.slice(inicio).forEach((linha, offset) => {
        if (!linha.some((cell) => String(cell || "").trim())) return;
        const [unidadeRaw, serieRaw, turnoRaw] = linha;
        const unidade = String(unidadeRaw || "").trim(); const serie = String(serieRaw || "").trim();
        const serieCadastrada = nomesSegmentos.find((item) => canon(item) === canon(serie));
        const numeroLinha = inicio + offset + 1;
        if (!unidade || !serie || !turnoRaw) { erros.push(`Linha ${numeroLinha}: unidade, série e turno são obrigatórios.`); return; }
        if (!serieCadastrada) { ignoradas.push(`Linha ${numeroLinha}: segmento "${serie}" não cadastrado.`); return; }
        const turnoCanonico = canon(turnoRaw);
        const turno = turnoCanonico === "manha" || turnoCanonico === "m" ? "M" : turnoCanonico === "tarde" || turnoCanonico === "t" ? "T" : "";
        if (!TURNOS.includes(turno)) { erros.push(`Linha ${numeroLinha}: turno inválido (use Manhã/M ou Tarde/T).`); return; }
        const turmas = linha.slice(primeiraColunaTurma).map((item) => String(item || "").trim()).filter(Boolean);
        if (!turmas.length) { erros.push(`Linha ${numeroLinha}: preencha pelo menos um nome de turma.`); return; }
        turmas.forEach((turma) => dados.push({ unidade: normalizarNome(unidade), serie: serieCadastrada, turno, turma }));
      });
      setCsvData(dados); setCsvErros(erros); setCsvIgnoradas(ignoradas);
    } catch (error) {
      console.error(error); setCsvData([]); setCsvIgnoradas([]); setCsvErros(["Não foi possível ler a planilha. Envie um arquivo .xlsx ou .xls."]);
    }
    event.target.value = "";
  };

  const confirmarImportacao = async () => {
    if (!adminNucleo) { setErro("Você não tem permissão para importar turmas."); return; }
    if (!csvData.length || csvErros.length) return;
    setSalvando(true);
    try {
      const batch = writeBatch(db);
      const existentes = new Set(todasUnidades.map((u) => u.toLocaleLowerCase("pt-BR")));
      const novas = new Set();
      csvData.forEach((item) => {
        const k = item.unidade.toLocaleLowerCase("pt-BR");
        if (!existentes.has(k)) { novas.add(item.unidade); existentes.add(k); }
      });
      novas.forEach((nome) => { batch.set(doc(collection(db, "unidades_db")), { nome, anoLetivo, criadoEm: serverTimestamp() }); });
      csvData.forEach((item) => {
        batch.set(doc(collection(db, "turmas_escolares")), { ...item, ativo: true, anoLetivo, criadoEm: serverTimestamp(), atualizadoEm: serverTimestamp() });
      });
      await batch.commit();
      await invalidarCachePorPrefixo("unidades_db:", "public");
      await invalidarCachePorPrefixo("turmas_escolares:", auth.currentUser?.uid);
      invalidarCacheDadosCadastroPublicos(anoLetivo);
      concluir("Importação concluída.");
    } catch (e) { console.error(e); setErro("Erro ao importar os dados."); } finally { setSalvando(false); }
  };

  const criarCalendario = async () => {
    setErro(""); if (!adminNucleo) { setErro("Você não tem permissão para criar calendários."); return; }
    if (!novoCal.nome.trim() || !novoCal.inicio || !novoCal.fim) { setErro("Preencha todos os campos."); return; }
    if (novoCal.fim < novoCal.inicio) { setErro("A data final deve ser posterior à inicial."); return; }
    if (novoCal.inicio.slice(0, 4) !== novoCal.fim.slice(0, 4)) { setErro("As datas do calendário devem pertencer ao mesmo ano."); return; }
    setSalvando(true);
    try {
      await addDoc(collection(db, "calendarios"), {
        nome: novoCal.nome.trim(), inicio: novoCal.inicio, fim: novoCal.fim, excecoes: [], criadoEm: serverTimestamp(),
      });
      await invalidarCachePorPrefixo("calendarios", "public");
      concluir("Calendário criado com sucesso.");
    } catch (e) { console.error(e); setErro("Erro ao criar calendário."); } finally { setSalvando(false); }
  };

  const adicionarExcecao = async () => {
    setErro(""); if (!calSel) return;
    if (!gerente) { setErro("Você não tem permissão para adicionar exceções."); return; }
    if (!excecao.dataInicio) { setErro("Informe a data inicial."); return; }
    if (!unidExc) { setErro("Selecione uma unidade."); return; }
    if (unidExc === "Todas" && excecao.tipo !== "todas") { setErro("Exceções por série ou turma precisam de uma unidade específica."); return; }
    const fim = excecao.dataFim || excecao.dataInicio;
    if (fim < excecao.dataInicio) { setErro("A data final é inválida."); return; }
    if (excecao.tipo === "serie" && !excecao.serie) { setErro("Selecione uma série."); return; }
    if (excecao.tipo === "turma" && !excecao.turma) { setErro("Selecione uma turma."); return; }
    const unidadeExcecao = unidExc === "Todas" ? null : unidadeAtual;
    if (unidadeExcecao && !pertenceAoEscopo(unidadeExcecao, unidadesPermitidas)) { setErro("Você não tem permissão para adicionar exceções nessa unidade."); return; }
    if (!adminNucleo && !unidadeExcecao) { setErro("Selecione uma unidade específica para adicionar a exceção."); return; }
    if (ehDirecao && !ehRegional && !adminNucleo && unidadeExcecao !== unidadePerfil) { setErro("Você só pode adicionar exceções na sua unidade."); return; }
    setSalvando(true);
    try {
      const nova = { id: crypto.randomUUID(), dataInicio: excecao.dataInicio, dataFim: fim, motivo: excecao.motivo.trim() || "Sem motivo", tipo: excecao.tipo, serie: excecao.tipo === "serie" ? excecao.serie : null, turma: excecao.tipo === "turma" ? excecao.turma : null, unidade: unidadeExcecao };
      await updateDoc(doc(db, "calendarios", calSel.id), { excecoes: [...(calSel.excecoes || []), nova] });
      await invalidarCachePorPrefixo("calendarios", "public");
      setExcecao({ dataInicio: "", dataFim: "", motivo: "", tipo: "todas", serie: "", turma: "" });
      concluir("Exceção adicionada.");
    } catch (e) { console.error(e); setErro("Erro ao adicionar exceção."); } finally { setSalvando(false); }
  };

  const removerExcecoes = async (ids, todas = false) => {
    if (!calSel) return;
    if (!podeTurma) { setErro("Você não tem permissão para remover exceções."); return; }
    const autorizadas = excecoesVisiveis(calSel);
    const idsAlvo = todas
      ? autorizadas.map((item) => item.id)
      : autorizadas.filter((item) => ids.includes(item.id)).map((item) => item.id);
    if (!idsAlvo.length) return;
    const mensagem = todas
      ? `Excluir todas as ${idsAlvo.length} exceções deste calendário?`
      : idsAlvo.length === 1
        ? "Remover esta exceção?"
        : `Remover as ${idsAlvo.length} exceções selecionadas?`;
    if (!(await confirmarAcao({
      title: todas ? "Excluir todas as exceções?" : idsAlvo.length === 1 ? "Remover exceção?" : "Remover exceções?",
      message: mensagem,
      danger: true,
      confirmLabel: todas ? "Excluir todas" : "Remover",
    }))) return;
    setSalvando(true);
    try {
      const idsRemovidos = new Set(idsAlvo);
      await updateDoc(doc(db, "calendarios", calSel.id), {
        excecoes: (calSel.excecoes || []).filter((item) => !idsRemovidos.has(item.id)),
      });
      await invalidarCachePorPrefixo("calendarios", "public");
      setExcecoesSelecionadas(new Set());
    } catch (e) {
      console.error("Erro ao remover exceções:", e);
      setErro("Não foi possível remover as exceções.");
    } finally {
      setSalvando(false);
    }
  };
  const removerExcecao = (id) => removerExcecoes([id]);

  const excluirTurma = async (turma, anoExclusao = (tela === "r-turma" ? anoTurmasLista : anoLetivo)) => {
    setErro(""); if (!podeTurma) { setErro("Você não tem permissão para excluir turmas."); return; }
    if (!pertenceAoEscopo(turma.unidade, unidadesPermitidas)) { setErro("Você não tem permissão para excluir turmas dessa unidade."); return; }
    if (!(await confirmarAcao({
      title: `Excluir turma · ${anoExclusao}`,
      message: `Excluir a turma "${turma.turma}" somente do ano letivo ${anoExclusao}?\n\nOs registros dos anos anteriores não serão alterados.`,
      danger: true,
      confirmLabel: "Excluir deste ano",
    }))) return;
    try {
      await deleteDoc(doc(db, "turmas_escolares", turma.id));
      await invalidarCachePorPrefixo("turmas_escolares:", auth.currentUser?.uid);
      invalidarCacheDadosCadastroPublicos(anoExclusao);
    }
    catch (e) { console.error(e); setErro("Não foi possível excluir a turma."); }
  };

  const excluirUnidadeCompleta = async (unidade) => {
    setErro(""); if (!adminNucleo) { setErro("Você não tem permissão para excluir unidades."); return; }
    let daUnidade = [];
    try {
      const snapshot = await getDocs(query(
        collection(db, "turmas_escolares"),
        where("unidade", "==", unidade.nome)
      ));
      daUnidade = filtrarRegistrosPorAno(snapshot.docs, anoLetivo, (item) => item.data())
        .map((item) => ({ id: item.id }));
    } catch (error) {
      console.error("Erro ao consultar turmas antes de excluir a unidade:", error);
      setErro("Não foi possível verificar as turmas desta unidade.");
      return;
    }
    const msg = `Excluir a unidade "${unidade.nome}" somente do ano letivo ${anoLetivo}?` +
      (daUnidade.length ? `\n\n${daUnidade.length} turma(s) deste ano também serão excluídas.` : "") +
      "\n\nOs registros dos anos anteriores não serão alterados.";
    if (!(await confirmarAcao({
      title: `Excluir unidade · ${anoLetivo}`,
      message: msg,
      danger: true,
      confirmLabel: "Excluir deste ano",
    }))) return;
    setSalvando(true);
    try {
      for (let inicio = 0; inicio < daUnidade.length; inicio += 450) {
        const batch = writeBatch(db);
        daUnidade.slice(inicio, inicio + 450).forEach((turma) => {
          batch.delete(doc(db, "turmas_escolares", turma.id));
        });
        await batch.commit();
      }
      await deleteDoc(doc(db, "unidades_db", unidade.id));
      await invalidarCachePorPrefixo("unidades_db:", "public");
      await invalidarCachePorPrefixo("turmas_escolares:", auth.currentUser?.uid);
      invalidarCacheDadosCadastroPublicos(anoLetivo);
    } catch (e) { console.error(e); setErro("Erro ao excluir unidade."); } finally { setSalvando(false); }
  };

  const excluirCalendario = async (cal) => {
    setErro(""); if (!adminNucleo) { setErro("Você não tem permissão para excluir calendários."); return; }
    if (!(await confirmarAcao({ title: "Excluir calendário?", message: `Excluir o calendário "${cal.nome}"?`, danger: true, confirmLabel: "Excluir" }))) return;
    try {
      await deleteDoc(doc(db, "calendarios", cal.id));
      await invalidarCachePorPrefixo("calendarios", "public");
    }
    catch (e) { console.error(e); setErro("Erro ao excluir calendário."); }
  };

  const excluirSincronismo = async (sincronismo) => {
    if (!(await confirmarAcao({ title: "Remover sincronismo?", message: `Remover o sincronismo "${sincronismo.nome}" e todas as guias?`, danger: true, confirmLabel: "Remover" }))) return;
    try { await removerSincronismo(sincronismo.id); }
    catch (e) { console.error(e); setErro("Não foi possível remover o sincronismo."); }
  };

  const excluirMateria = async (materia) => {
    if (!(await confirmarAcao({
      title: `Remover matéria · ${anoLetivo}`,
      message: `Remover "${materia.nome}" e os sincronismos vinculados somente do ano letivo ${anoLetivo}?\n\nOs registros dos anos anteriores não serão alterados.`,
      danger: true,
      confirmLabel: "Remover deste ano",
    }))) return;
    setSalvando(true); setErro("");
    try { await removerMateria(materia, anoLetivo); }
    catch (e) { console.error(e); setErro("Não foi possível remover a matéria."); } finally { setSalvando(false); }
  };

  const salvarRegional = async () => {
    if (!regSel || !adminNucleo) return;
    setSalvando(true);
    try { await updateDoc(doc(db, "users", regSel.id), { unidadesComando: unidadesTemp }); concluir("Unidades do regional salvas."); }
    catch (e) { console.error(e); setErro("Erro ao salvar as unidades do regional."); } finally { setSalvando(false); }
  };

  const usuarioNoEscopo = (u) => {
    const meuEmail = String(perfilAtivo?.email || "").toLowerCase();
    if (meuEmail && String(u.email || "").toLowerCase() === meuEmail) return false;
    if (adminNucleo) return true;
    if (!podeTurma || !unidadesPermitidas.length) return false;
    const cs = normalizarCargos(u);
    if (cs.some((c) => ["admin", "administrador", "nucleo", "regional"].includes(c))) return false;
    return unidadesDoUsuario(u).some((x) => pertenceAoEscopo(x, unidadesPermitidas));
  };

  const excluirUsuario = async (u) => {
    setErro(""); if (!usuarioNoEscopo(u)) { setErro("Você não tem permissão para excluir este usuário."); return; }
    if (!(await confirmarAcao({ title: "Excluir usuário?", message: `Excluir o usuário "${u.nome || u.email}"? Esta ação é permanente.`, danger: true, confirmLabel: "Excluir" }))) return;
    try { await deleteDoc(doc(db, "users", u.id)); usuariosRef.current = usuariosRef.current.filter((x) => x.id !== u.id); setUsuarios(usuariosRef.current); }
    catch (e) { console.error(e); setErro("Não foi possível excluir o usuário."); }
  };

  const opcoesDisponiveis = obterMaisOpcoes(perfilAtivo);
  const ADD = opcoesDisponiveis.filter((option) => option.mode === "adicionar");
  const REM = opcoesDisponiveis.filter((option) => option.mode === "remover");
  const usarCarrosselGerencial = modo === "adicionar" && (ehRegional || ehDirecao) && !adminNucleo;
  const usarCarrosselDestaques = modo === "adicionar" && adminNucleo;
  const scrollEsquerda = () => scrollRef.current?.scrollBy({ left: -320, behavior: "smooth" });
  const scrollDireita = () => scrollRef.current?.scrollBy({ left: 320, behavior: "smooth" });

  const TITULOS = {
    materia: "Cadastrar matéria", "ver-sincronismo": "Conferir sincronismo", turma: "Nova turma", unidade: "Nova unidade", "turmas-excel": "Importar turmas",
    calendario: "Novo calendário", excecao: "Nova exceção", regional: "Atribuir unidades", segmento: "Novo segmento", sincronismo: "Novo sincronismo",
    "r-sincronismo": "Editar sincronismo", "r-turma": "Editar turma", "r-unidade": "Editar unidade", "r-calendario": "Editar calendário",
    "r-excecao": "Editar exceção", "r-usuario": "Editar usuário", "r-segmento": "Editar segmento", "r-materia": "Editar matéria",
  };
  const DESCRICOES = {
    materia: "Cadastre uma matéria para usar nos sincronismos e planejamentos.",
    "ver-sincronismo": "Encontre um sincronismo e abra o planejamento da matéria.",
    turma: "Informe a unidade, o segmento e os dados da nova turma.",
    unidade: "Cadastre uma unidade escolar para organizar turmas e equipes.",
    "turmas-excel": "Importe várias turmas a partir de uma planilha Excel.",
    calendario: "Defina o período letivo e as datas do calendário.",
    excecao: "Configure uma data especial para uma unidade, série ou turma.",
    regional: "Selecione as unidades que o perfil regional poderá gerenciar.",
    segmento: "Cadastre um segmento ou série para as turmas.",
    sincronismo: "Cadastre uma ementa e defina onde ela ficará disponível.",
    "r-sincronismo": "Consulte e gerencie os sincronismos cadastrados.",
    "r-turma": "Consulte, edite ou remova turmas do seu escopo.",
    "r-unidade": "Consulte unidades e gerencie as turmas vinculadas.",
    "r-calendario": "Consulte, edite ou remova calendários.",
    "r-excecao": "Consulte, edite ou remova exceções de calendário.",
    "r-usuario": "Consulte e gerencie usuários do seu escopo.",
    "r-segmento": "Consulte, edite ou remova segmentos cadastrados.",
    "r-materia": "Consulte, edite ou remova matérias cadastradas.",
    usuario: "Crie um novo acesso para professores e equipes.",
  };
  
  const acaoRelacionada = TELAS_RELACIONADAS[tela];
  const abrirTelaRelacionada = () => acaoRelacionada && ir(acaoRelacionada.tela);

  const normalizarBusca = (texto) => String(texto || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase("pt-BR");
  const termo = normalizarBusca(busca);
  const filtra = (...partes) => !termo || normalizarBusca(partes.filter(Boolean).join(" ")).includes(termo);

  const excecoesVisiveis = (cal) => (cal?.excecoes || []).filter((e) => { if (adminNucleo) return true; const u = unidadeDaExcecao(e); return u !== null && pertenceAoEscopo(u, unidadesPermitidas); });
  const excecoesFiltradas = calSel
    ? excecoesVisiveis(calSel).filter((e) => filtra(e.motivo, unidadeDaExcecao(e), e.serie, e.turma, e.tipo, e.dataInicio, e.dataFim))
    : [];
  const anosSincronismos = [...new Set([
    ...anosLetivos,
    ...sincronismosAtuais.map((item) => String(item.ano ?? "").trim()).filter(Boolean),
  ])]
    .sort((a, b) => b.localeCompare(a, "pt-BR", { numeric: true }));
  const totalPaginasSegmentos = Math.max(
    paginaSegmentos,
    Math.ceil(itensListaPaginada.length / 10),
    temMaisItensListaPaginada ? paginaSegmentos + 1 : paginaSegmentos
  );
  const irParaPaginaSegmentos = (pagina) => {
    const alvo = Math.max(1, pagina);
    if (alvo * 10 > itensListaPaginada.length && temMaisItensListaPaginada) {
      carregarMaisItensListaPaginada();
    }
    setPaginaSegmentos(alvo);
  };
  const sincronismosFiltrados = sincronismosAtuais.filter((item) => {
    const ano = String(item.ano ?? "").trim();
    const correspondeAoAno = anoSincronismoFiltro === "sem-ano"
      ? !ano
      : ano === anoSincronismoFiltro;
    if (!correspondeAoAno) return false;
    const unidades = normalizarListaCampo(item.unidades);
    const unidadesExcluidas = normalizarListaCampo(item.unidadesExcluidas);
    const todas = item.todasUnidades === true
      || (item.todasUnidades !== false && unidades.length === 0 && unidadesExcluidas.length === 0);
    const modo =
      todas
        ? unidadesExcluidas.length
          ? "todasMenos"
          : "todas"
        : unidades.length === 1
          ? "uma"
          : unidades.length > 1
            ? "selecionadas"
            : "todos";
    const correspondeAoModo = filtroUnidadesSincronismo === "todos" || modo === filtroUnidadesSincronismo;
    return correspondeAoModo && filtra(item.nome, item.materiaNome, item.materia, item.ano);
  });
  const sincronismosVisiveis = sincronismosFiltrados.slice(
    (paginaSincronismos - 1) * 10,
    paginaSincronismos * 10,
  );
  const totalPaginasSincronismos = Math.max(
    1,
    Math.ceil(sincronismosFiltrados.length / 10),
    temMaisItensListaPaginada ? paginaSincronismos + 1 : 1,
  );
  const carregarPaginaSincronismos = (pagina) => {
    const alvo = Math.max(1, pagina);
    if (alvo * 10 > sincronismosAtuais.length && temMaisItensListaPaginada) {
      carregarMaisItensListaPaginada();
    }
    setPaginaSincronismos(alvo);
  };
  const excecoesSelecionadasVisiveis = excecoesFiltradas.filter((item) => excecoesSelecionadas.has(item.id));
  const todasExcecoesVisiveisSelecionadas = excecoesFiltradas.length > 0
    && excecoesFiltradas.every((item) => excecoesSelecionadas.has(item.id));

  const listaCalendarios = (
    <div className="flex flex-col gap-2">
      {calendariosAtuais.filter((c) => filtra(c.nome, c.inicio, c.fim)).length === 0 ? <Vazio>Nenhum calendário cadastrado.</Vazio> : calendariosAtuais.filter((c) => filtra(c.nome, c.inicio, c.fim)).map((c) => (
        <ItemLista key={c.id} titulo={c.nome} subtitulo={`${fmt(c.inicio)} até ${fmt(c.fim)}`} onClick={() => setCalSelId(c.id)} />
      ))}
    </div>
  );

  const turmasDaUnidadeExc = turmasPermitidas
    .filter((t) => normalizarUnidadeParaBusca(t.unidade) === normalizarUnidadeParaBusca(unidadeAtual))
    .sort((a, b) => String(a.turma).localeCompare(String(b.turma), "pt-BR"));
  const turmasDaLista = collectionDaLista === "turmas_escolares"
    ? filtrarRegistrosPorAno(itensListaPaginada, tela === "r-turma" ? anoTurmasLista : anoLetivo)
      .map((item) => ({ id: item.id, unidade: item.unidade, serie: item.serie, turno: item.turno, turma: item.turma, ativo: item.ativo !== false }))
      .filter((item) => adminNucleo || pertenceAoEscopo(item.unidade, unidadesPermitidas))
      .filter((item) => tela !== "r-turma" || normalizarUnidadeParaBusca(item.unidade) === normalizarUnidadeParaBusca(unidadeTurmasLista))
    : turmasPermitidas;
  const turmasRemover = turmasDaLista.filter((t) => filtra(t.turma, t.unidade, t.serie)).sort((a, b) => String(a.unidade).localeCompare(String(b.unidade), "pt-BR") || String(a.turma).localeCompare(String(b.turma), "pt-BR"));
  const turmasVisiveisLista = turmasRemover.slice(0, limiteTurmasLista);

  useEffect(() => {
    if (
      tela === "r-turma" && anoTurmasLista && unidadeTurmasLista
      && !carregandoListaPaginada && temMaisItensListaPaginada
      && turmasDaLista.length < limiteTurmasLista && itensListaPaginada.length > 0
    ) {
      carregarMaisItensListaPaginada();
    }
  }, [
    tela, anoTurmasLista, unidadeTurmasLista, carregandoListaPaginada,
    temMaisItensListaPaginada, turmasDaLista.length, limiteTurmasLista,
    itensListaPaginada.length, carregarMaisItensListaPaginada,
  ]);

  const carregarMaisTurmasLista = () => {
    setLimiteTurmasListaState((atual) => ({
      chave: chaveTurmasLista,
      valor: (atual.chave === chaveTurmasLista ? atual.valor : 10) + 10,
    }));
    if (turmasDaLista.length <= limiteTurmasLista && temMaisItensListaPaginada) {
      carregarMaisItensListaPaginada();
    }
  };
  const usuariosRemover = usuarios.filter(usuarioNoEscopo).filter((u) => filtra(u.nome, u.email)).sort((a, b) => String(a.nome || "").localeCompare(String(b.nome || ""), "pt-BR"));
  const unidadesRemover = filtrarRegistrosPorAno(itensListaPaginada, anoLetivo)
    .map((item) => ({ id: item.id, nome: item.nome, segmentos: item.segmentos }))
    .filter((item) => item.nome && (adminNucleo || pertenceAoEscopo(item.nome, unidadesPermitidas)))
    .filter((item) => filtra(item.nome));
  const unidadesDaPagina = unidadesRemover.slice((paginaUnidades - 1) * 10, paginaUnidades * 10);
  const totalPaginasUnidades = Math.max(1, Math.ceil(unidadesRemover.length / 10));

  useEffect(() => {
    if (
      tela === "r-unidade"
      && unidadesRemover.length < paginaUnidades * 10
      && temMaisItensListaPaginada
      && !carregandoListaPaginada
    ) {
      carregarMaisItensListaPaginada();
    }
  }, [
    tela, paginaUnidades, unidadesRemover.length,
    temMaisItensListaPaginada, carregandoListaPaginada,
    carregarMaisItensListaPaginada,
  ]);
  useEffect(() => {
    if (
      tela === "r-unidade"
      && paginaUnidades > 1
      && !temMaisItensListaPaginada
      && !carregandoListaPaginada
      && unidadesRemover.length <= (paginaUnidades - 1) * 10
    ) {
      setPaginaUnidades((pagina) => Math.max(1, pagina - 1));
    }
  }, [
    tela, paginaUnidades, temMaisItensListaPaginada,
    carregandoListaPaginada, unidadesRemover.length,
  ]);

  if (perfilCarregando) {
    return (
      <div className={`${inline ? "min-h-[65vh]" : "fixed inset-0 z-[200]"} flex items-center justify-center bg-white`}>
        <p className="text-sm font-semibold text-gray-500 animate-pulse">Carregando...</p>
      </div>
    );
  }

  const abrirEditor = (titulo, campos, salvar, anoAplicacao = null, extras = {}) => {
    setValoresEditor(Object.fromEntries(campos.map((campo) => [campo.id, campo.value ?? ""])));
    setEditor({ titulo, campos, salvar, anoAplicacao, ...extras });
  };
  const abrirEditorUnidade = (unidade) => {
    const segmentosAtribuidos = Array.isArray(unidade.segmentos)
      ? unidade.segmentos.map((item) => String(item).trim()).filter(Boolean)
      : [];
    abrirEditor(
      "unidade",
      [],
      async (_, __, segmentosSelecionados = []) => {
        const selecionados = new Set(segmentosSelecionados);
        const segmentosLegados = new Set(normalizarListaCampo(unidade.segmentos));
        const segmentosConhecidos = new Set(segmentosCarregados.map((segmento) => segmento.id));
        const atualizacoes = [];

        segmentosCarregados.forEach((segmento) => {
          const global = segmentoEhGlobal(segmento);
          const estaAtribuido = segmentoDisponivelNaUnidade(segmento, unidade.nome)
            || (!global && segmentosLegados.has(segmento.id));
          const deveAtribuir = selecionados.has(segmento.id);
          if (estaAtribuido === deveAtribuir) return;

          const unidades = normalizarListaCampo(segmento.unidades);
          const unidadesExcluidas = normalizarListaCampo(segmento.unidadesExcluidas);
          if (global) {
            const unidadeExcluida = unidadesExcluidas.some((item) =>
              normalizarUnidadeParaBusca(item) === normalizarUnidadeParaBusca(unidade.nome)
            );
            const atualizadas = deveAtribuir
              ? unidadesExcluidas.filter((item) =>
                normalizarUnidadeParaBusca(item) !== normalizarUnidadeParaBusca(unidade.nome)
              )
              : unidadeExcluida ? unidadesExcluidas : [...unidadesExcluidas, unidade.nome];
            atualizacoes.push({
              referencia: doc(db, "segmentos_db", segmento.id),
              dados: { unidades, todasUnidades: true, unidadesExcluidas: atualizadas },
            });
            return;
          }

          const unidadeJaAtribuida = unidades.some((item) =>
            normalizarUnidadeParaBusca(item) === normalizarUnidadeParaBusca(unidade.nome)
          );
          const atualizadas = deveAtribuir
            ? unidadeJaAtribuida ? unidades : [...unidades, unidade.nome]
            : unidades.filter((item) =>
              normalizarUnidadeParaBusca(item) !== normalizarUnidadeParaBusca(unidade.nome)
            );
          atualizacoes.push({
            referencia: doc(db, "segmentos_db", segmento.id),
            dados: { unidades: atualizadas, todasUnidades: false },
          });
        });

        const referenciasLegadasDesconhecidas = [...segmentosLegados]
          .filter((id) => !segmentosConhecidos.has(id));
        atualizacoes.push({
          referencia: doc(db, "unidades_db", unidade.id),
          dados: { segmentos: [...new Set([...referenciasLegadasDesconhecidas, ...selecionados])] },
        });

        for (let inicio = 0; inicio < atualizacoes.length; inicio += 450) {
          const batch = writeBatch(db);
          atualizacoes.slice(inicio, inicio + 450).forEach(({ referencia, dados }) => {
            batch.update(referencia, dados);
          });
          await batch.commit();
        }
      },
      anoLetivo,
      { tipo: "unidade", unidade, segmentos: segmentosAtribuidos }
    );
  };
  const abrirEditorSincronismo = async (item) => {
    if (salvando) return;
    setErro("");
    setSalvando(true);
    try {
      const guias = await obterGuiasSincronismo(item.id);
      const segmentosSalvos = [
        ...(Array.isArray(item.segmentos) ? item.segmentos : []),
        ...guias.flatMap((guia) => Array.isArray(guia.segmentos) ? guia.segmentos : (guia.segmento ? [guia.segmento] : [])),
      ];
      const { data: segmentosBanco } = await loadCachedData("public", "segmentos_db:catalogo", async () => {
        const snapshot = await getDocs(collection(db, "segmentos_db"));
        return snapshot.docs
          .map((segmentoDoc) => String(segmentoDoc.data().nome || "").trim())
          .filter(Boolean)
          .sort((a, b) => a.localeCompare(b, "pt-BR"));
      });
      const opcoes = [...new Map(
        [...segmentosBanco, ...segmentosSalvos]
          .map((segmento) => String(segmento || "").trim())
          .filter(Boolean)
          .map((segmento) => [normalizarSegmento(segmento), segmento])
      ).values()];
      const campos = [
        { id: "nome", label: "Nome", value: item.nome },
        { id: "ano", label: "Ano", value: item.ano },
      ];
      const unidadesSalvas = Array.isArray(item.unidades) ? item.unidades : [];
      const unidadesExcluidas = Array.isArray(item.unidadesExcluidas) ? item.unidadesExcluidas : [];
      const modoUnidades = item.todasUnidades === false
        ? (unidadesSalvas.length === 1 ? "uma" : "selecionadas")
        : (unidadesExcluidas.length === 1 ? "todasMenos" : "todas");
      setValoresEditor(Object.fromEntries(campos.map((campo) => [campo.id, campo.value ?? ""])));
      setEditor({
        titulo: "sincronismo",
        campos,
        tipo: "sincronismo",
        guias: guias.map((guia) => ({
          ...guia,
          segmentos: [...new Set(Array.isArray(guia.segmentos) ? guia.segmentos : (guia.segmento ? [guia.segmento] : []))],
        })),
        opcoesSegmento: opcoes,
        unidades: {
          modo: modoUnidades,
          unidadeUnica: modoUnidades === "uma" ? unidadesSalvas[0] || "" : "",
          unidadeExcluida: modoUnidades === "todasMenos" ? unidadesExcluidas[0] || "" : "",
          selecionadas: modoUnidades === "selecionadas" ? unidadesSalvas : [],
        },
        salvar: async (valores, guiasAtualizadas, configuracaoUnidades) => {
          const config = configuracaoUnidades || {};
          if (config.modo === "uma" && !config.unidadeUnica) {
            throw new Error("Selecione a unidade deste sincronismo.");
          }
          if (config.modo === "selecionadas" && !config.selecionadas?.length) {
            throw new Error("Selecione pelo menos uma unidade.");
          }
          if (config.modo === "todasMenos" && !config.unidadeExcluida) {
            throw new Error("Selecione a unidade que ficará de fora.");
          }
          const unidades = config.modo === "uma"
            ? [config.unidadeUnica]
            : config.modo === "selecionadas"
              ? config.selecionadas
              : [];
          const meta = {
            nome: valores.nome.trim(),
            ano: String(valores.ano).trim(),
            unidades,
            unidadesExcluidas: config.modo === "todasMenos" ? [config.unidadeExcluida] : [],
            todasUnidades: config.modo !== "uma" && config.modo !== "selecionadas",
          };
          if (!guiasAtualizadas.length) {
            await updateDoc(doc(db, "sincronismos", item.id), meta);
            return;
          }
          await atualizarSincronismo(item.id, meta, guiasAtualizadas);
        },
      });
    } catch (error) {
      console.error("Erro ao carregar as guias do sincronismo:", error);
      setErro("Não foi possível carregar as guias do sincronismo.");
    } finally {
      setSalvando(false);
    }
  };
  const salvarEditor = async () => {
    if (!editor || salvando) return;
    if (editor.anoAplicacao && !(await confirmarAcao({
      title: `Confirmar alteração · ${editor.anoAplicacao}`,
      message: `Esta alteração será aplicada somente ao ano letivo ${editor.anoAplicacao}. Dados dos anos anteriores não serão alterados.`,
      confirmLabel: "Confirmar alteração",
    }))) return;
    setSalvando(true);
    try {
      await editor.salvar(
        valoresEditor,
        editor.guias,
        editor.tipo === "unidade" ? editor.segmentos : editor.unidades
      );
      await invalidarCachePorPrefixo("materias_db:", "public");
      await invalidarCachePorPrefixo("unidades_db:", "public");
      await invalidarCachePorPrefixo("segmentos_db:", "public");
      await invalidarCachePorPrefixo("turmas_escolares:", auth.currentUser?.uid);
      if (editor.tipo === "turma") {
        invalidarCacheDadosCadastroPublicos(editor.anoAplicacao || anoLetivo);
      }
      await invalidarCachePorPrefixo("calendarios", "public");
      if (editor.tipo === "unidade" || editor.tipo === "segmento") {
        invalidarCacheDadosCadastroPublicos(anoLetivo);
      }
      setEditor(null);
      if (editor.tipo === "segmento") setPaginaSegmentos(1);
      setSucesso("Alterações salvas.");
      setTimeout(() => setSucesso(""), 3500);
    }
    catch (error) { console.error("Erro ao editar registro:", error); setErro(error.message || "Não foi possível salvar as alterações."); }
    finally { setSalvando(false); }
  };

  const mostrarRemover = modo === "remover" && REM.length > 0;
  const servicosMenu = (mostrarRemover ? REM : ADD).filter((item) => filtra(item.label, item.desc));
  const IDS_DESTAQUES_ADMIN_NUCLEO = [
    "sincronismo",
    "ver-sincronismo",
    "calendario",
    "excecao",
    "regional",
  ];
  const destaquesAdminNucleo = usarCarrosselDestaques
    ? servicosMenu.filter((item) => IDS_DESTAQUES_ADMIN_NUCLEO.includes(item.id))
    : [];
  const opcoesParaVoce = usarCarrosselDestaques
    ? servicosMenu.filter((item) => !IDS_DESTAQUES_ADMIN_NUCLEO.includes(item.id))
    : servicosMenu;
  const iconeDaTela = MAIS_MENU_OPTIONS.find((item) => item.id === tela)?.icon
    || MAIS_MENU_OPTIONS.find((item) => item.id === tela?.replace(/^r-/, ""))?.icon
    || Layers;

  if (tela) {
    const telaEspecial = ["sincronismo", "materia", "usuario"].includes(tela);
    const editandoSincronismo = tela === "r-sincronismo" && editor?.tipo === "sincronismo";
    const telaComAno = ["materia", "r-materia", "turma", "r-turma", "unidade", "r-unidade", "segmento", "r-segmento"].includes(tela);

    return (
      <BottomSheetShell
        title={TITULOS[tela]}
        description={editandoSincronismo ? "Atualize os dados e os segmentos das guias." : DESCRICOES[tela]}
        icon={iconeDaTela}
        onClose={onClose}
        onCloseButton={voltar}
        headerAction={acaoRelacionada && <AcaoRelacionada acao={acaoRelacionada} onClick={abrirTelaRelacionada} />}
        maxWidth="max-w-4xl"
        minHeight="min-h-[80dvh]"
      >
        <div className="space-y-6">
          {sucesso && <div className="mb-6 flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700"><CheckCircle2 size={16} /> {sucesso}</div>}
          {erro && <div className="mb-6 rounded-xl bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">{erro}</div>}

          {telaComAno && (
            <label className="block max-w-xs">
              <Label>Ano letivo</Label>
              <select value={anoLetivo} onChange={(event) => setAnoLetivo(event.target.value)} disabled={carregandoAnos || anosLetivos.length === 0} className={field}>
                {anosLetivos.length === 0 && <option value="">{carregandoAnos ? "Carregando anos…" : erroAnos || "Nenhum calendário cadastrado"}</option>}
                {anosLetivos.map((ano) => <option key={ano} value={ano}>{ano}</option>)}
              </select>
            </label>
          )}

          {tela === "sincronismo" && <SyncModal inline embedded onClose={() => setTela(null)} />}

          {tela === "materia" && <MateriasModal inline embedded anoLetivo={anoLetivo} onClose={() => setTela(null)} />}

          {tela === "usuario" && (
            <CadastrarUsuario
              onClose={() => setTela(null)}
              onSuccess={() => onUsuarioCadastrado?.()}
              perfilAtivo={perfilAtivo}
              unidadesEscopo={unidadesEscopo}
              inline
              embedded
            />
          )}

          {!telaEspecial && <div className="w-full">
            {tela === "turma" && (
              <div className="w-full space-y-6">
                <div className="grid gap-x-8 gap-y-6 md:grid-cols-2">
                  <label className="block">
                    <Label>Unidade</Label>
                    <select value={novaTurma.unidade} onChange={(e) => setNovaTurma((a) => ({ ...a, unidade: e.target.value }))} className={field}><option value="">Selecione uma unidade</option>{unidadesPermitidas.map((u) => <option key={u} value={u}>{u}</option>)}</select>
                  </label>
                  <label className="block">
                    <Label>Série / Segmento</Label>
                    <select value={novaTurma.serie} onChange={(e) => setNovaTurma((a) => ({ ...a, serie: e.target.value }))} className={field}><option value="">Selecione uma série</option>{listaSeriesTurma.map((s) => <option key={s} value={s}>{s}</option>)}</select>
                  </label>
                  <div>
                    <Label>Turno</Label>
                    <div className="flex gap-2">{TURNOS.map((t) => <Chip key={t} ativo={novaTurma.turno === t} onClick={() => setNovaTurma((a) => ({ ...a, turno: t }))}>{t === "M" ? "Manhã" : "Tarde"}</Chip>)}</div>
                  </div>
                  <label className="block">
                    <Label>Nome da turma</Label>
                    <input value={novaTurma.turma} onChange={(e) => setNovaTurma((a) => ({ ...a, turma: e.target.value }))} placeholder="Ex.: 6º ano A" className={field} />
                  </label>
                </div>
                <div className="flex justify-end border-t border-gray-200 pt-5">
                  <button type="button" onClick={adicionarTurma} disabled={salvando || !unidadesPermitidas.length} className={`${btnPrimary} md:w-auto`}>{salvando ? "Salvando..." : "Cadastrar turma"}</button>
                </div>
              </div>
            )}

            {tela === "unidade" && (
              <div className="w-full space-y-6">
                <div className="grid items-end gap-6 md:grid-cols-[minmax(0,1fr)_auto]">
                  <label className="block">
                    <Label>Nome da unidade</Label>
                    <input autoFocus value={novaUnidadeNome} onChange={(e) => setNovaUnidadeNome(e.target.value)} placeholder="Ex.: Icaraí 1" className={field} />
                    <span className="mt-2 block text-xs text-gray-500">A primeira letra será convertida automaticamente para maiúscula.</span>
                  </label>
                  <button type="button" onClick={adicionarUnidade} disabled={salvando} className={`${btnPrimary} md:min-w-56 md:w-auto`}>{salvando ? "Salvando..." : "Cadastrar unidade"}</button>
                </div>
              </div>
            )}

            {tela === "turmas-excel" && (
              <div className="w-full space-y-6">
                <div className="space-y-2 border-l-2 border-gray-900 pl-4">
                  <h2 className="text-base font-semibold text-gray-900">Formato da planilha</h2>
                  <p className="text-sm leading-6 text-gray-600">Selecione um arquivo Excel (.xlsx ou .xls) com as colunas abaixo:</p>
                  <p className="text-sm font-medium text-gray-800">Unidade · Série · Turno · Nome da Turma · Nome da Turma...</p>
                </div>
                <input ref={fileInputRef} type="file" accept=".xlsx,.xls" onChange={handleFileUpload} className="hidden" />
                <button type="button" onClick={() => fileInputRef.current?.click()} className="flex min-h-14 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-gray-300 bg-[#f7f7f7] px-4 py-4 text-sm font-semibold text-gray-800 transition hover:border-gray-500 hover:bg-gray-50"><Upload size={18} /> Selecionar arquivo Excel</button>
                {!!csvIgnoradas.length && <div className="space-y-2 border-l-2 border-amber-500 pl-4"><p className="text-sm font-semibold text-amber-900">Linhas ignoradas ({csvIgnoradas.length})</p>{csvIgnoradas.map((aviso, i) => <p key={i} className="text-sm leading-5 text-amber-800">{aviso}</p>)}</div>}
                {csvErros.length > 0 && <div className="space-y-2 border-l-2 border-rose-500 pl-4"><p className="text-sm font-semibold text-rose-700">{csvErros.length} erro(s) encontrado(s)</p><div className="max-h-36 space-y-1 overflow-y-auto">{csvErros.map((e, i) => <p key={i} className="text-sm text-rose-700">{e}</p>)}</div></div>}
                {csvData.length > 0 && csvErros.length === 0 && (<><p className="flex items-center gap-2 text-sm font-medium text-emerald-700"><CheckCircle2 size={16} /> {csvData.length} turma(s) prontas para importação.</p><div className="flex justify-end border-t border-gray-200 pt-5"><button type="button" onClick={confirmarImportacao} disabled={salvando} className={`${btnPrimary} md:w-auto`}>{salvando ? "Importando..." : "Confirmar importação"}</button></div></>)}
              </div>
            )}

            {tela === "calendario" && (
              <div className="w-full space-y-6">
                <div className="max-w-3xl">
                  <Label>Nome do calendário</Label>
                  <input value={novoCal.nome} onChange={(e) => setNovoCal((a) => ({ ...a, nome: e.target.value }))} placeholder="Ex.: Ano letivo 2027" className={field} />
                </div>
                <div className="grid max-w-3xl grid-cols-1 gap-6 sm:grid-cols-2">
                  <div><Label>Data inicial</Label><input type="date" value={novoCal.inicio} onChange={(e) => setNovoCal((a) => ({ ...a, inicio: e.target.value }))} className={field} /></div>
                  <div><Label>Data final</Label><input type="date" value={novoCal.fim} onChange={(e) => setNovoCal((a) => ({ ...a, fim: e.target.value }))} className={field} /></div>
                </div>
                <div className="flex justify-end border-t border-gray-200 pt-5">
                  <button type="button" onClick={criarCalendario} disabled={salvando} className={`${btnPrimary} md:w-auto`}>{salvando ? "Salvando..." : "Criar calendário"}</button>
                </div>
              </div>
            )}

            {tela === "excecao" && !calSel && (<div className="w-full space-y-5"><p className="text-sm font-medium text-gray-700">Escolha o calendário</p>{listaCalendarios}</div>)}

            {tela === "excecao" && calSel && (
              <div className="w-full space-y-6">
                <p className="text-sm text-gray-500">{calSel.nome} · {fmt(calSel.inicio)} até {fmt(calSel.fim)}</p>
                <div>
                  <Label>Unidade</Label>
                  <div className="flex flex-wrap gap-2">
                    {unidadesPermitidas.length === 0 && (
                      <p className="text-sm text-gray-400">
                        {adminNucleo && carregandoUnidadesCadastro ? "Carregando unidades…" : "Nenhuma unidade disponível."}
                      </p>
                    )}
                    {unidadesPermitidas.map((u) => (
                      <Chip
                        key={u}
                        ativo={unidExc === u}
                        onClick={() => {
                          setUnidExc(u);
                          setExcecao((atual) => ({ ...atual, serie: "", turma: "" }));
                        }}
                      >
                        {u}
                      </Chip>
                    ))}
                    {adminNucleo && (
                      <Chip
                        key="Todas"
                        ativo={unidExc === "Todas"}
                        onClick={() => {
                          setUnidExc("Todas");
                          setExcecao((atual) => ({ ...atual, serie: "", turma: "" }));
                        }}
                      >
                        Todas as unidades
                      </Chip>
                    )}
                  </div>
                </div>
                <div className="grid max-w-3xl grid-cols-1 gap-6 sm:grid-cols-2">
                  <div><Label>Data inicial</Label><input type="date" value={excecao.dataInicio} onChange={(e) => setExcecao((a) => ({ ...a, dataInicio: e.target.value }))} className={field} /></div>
                  <div><Label>Data final</Label><input type="date" value={excecao.dataFim} min={excecao.dataInicio || undefined} onChange={(e) => setExcecao((a) => ({ ...a, dataFim: e.target.value }))} className={field} /></div>
                </div>
                <div className="max-w-3xl"><Label>Motivo</Label><input value={excecao.motivo} onChange={(e) => setExcecao((a) => ({ ...a, motivo: e.target.value }))} placeholder="Ex.: Feriado municipal" className={field} /></div>
                <div><Label>Aplicar em</Label><div className="flex flex-wrap gap-2">{[["todas", "Toda a unidade"], ["serie", "Uma série"], ["turma", "Uma turma"]].map(([id, label]) => <Chip key={id} ativo={excecao.tipo === id} onClick={() => setExcecao((a) => ({ ...a, tipo: id, serie: "", turma: "" }))}>{label}</Chip>)}</div></div>
                {excecao.tipo === "serie" && <div className="max-w-3xl space-y-2"><Label>Série</Label><select value={excecao.serie} onChange={(e) => setExcecao((a) => ({ ...a, serie: e.target.value }))} className={field}><option value="">Selecione uma série</option>{listaSeriesExcecao.map((s) => <option key={s} value={s}>{s}</option>)}</select></div>}
                {excecao.tipo === "turma" && <div className="max-w-3xl space-y-2"><Label>Turma</Label><select value={excecao.turma} onChange={(e) => setExcecao((a) => ({ ...a, turma: e.target.value }))} className={field}><option value="">Selecione uma turma</option>{turmasDaUnidadeExc.map((t) => <option key={t.id} value={t.turma}>{t.turma}</option>)}</select></div>}
                <div className="flex justify-end border-t border-gray-200 pt-5"><button type="button" onClick={adicionarExcecao} disabled={salvando || !unidExc || (unidExc === "Todas" && excecao.tipo !== "todas") || (excecao.tipo === "serie" && !excecao.serie) || (excecao.tipo === "turma" && (!excecao.turma || turmasDaUnidadeExc.length === 0))} className={`${btnPrimary} md:w-auto`}>{salvando ? "Salvando..." : "Adicionar exceção"}</button></div>
              </div>
            )}

            {tela === "regional" && !regSel && (<div className="w-full"><div className="divide-y divide-gray-200">{regionais.length === 0 ? <Vazio>{regionaisPaginados.loading ? "Carregando regionais…" : regionaisPaginados.error || "Nenhum regional nesta página."}</Vazio> : regionais.map((r) => (<ItemLista key={r.id} titulo={r.nome} subtitulo={`${r.email} · ${r.unidadesComando.length} unidade(s)`} onClick={() => { setRegSel(r); setUnidadesTemp([...(r.unidadesComando || [])]); }} />))}</div><ControlesPaginacaoLista loading={regionaisPaginados.loading} error={regionaisPaginados.error} hasMore={regionaisPaginados.hasMore} onLoadMore={regionaisPaginados.loadMore} onRetry={regionaisPaginados.reload} /></div>)}

            {tela === "regional" && regSel && (
              <div className="w-full space-y-6">
                <p className="text-sm text-gray-600">Unidades que <b className="font-semibold text-gray-900">{regSel.nome}</b> poderá gerenciar:</p>
                <div className="grid max-h-80 grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">{todasUnidades.map((u) => { const sel = unidadesTemp.includes(u); return <button key={u} type="button" onClick={() => setUnidadesTemp((at) => (sel ? at.filter((i) => i !== u) : [...at, u]))} className={`flex min-h-12 items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left text-sm font-medium transition-colors ${sel ? "border-gray-900 bg-gray-900 text-white" : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50"}`}>{u}{sel && <CheckCircle2 size={16} />}</button>; })}</div>
                <div className="flex justify-end border-t border-gray-200 pt-5"><button type="button" onClick={salvarRegional} disabled={salvando} className={`${btnPrimary} md:w-auto`}>{salvando ? "Salvando..." : "Salvar unidades"}</button></div>
              </div>
            )}

            {tela === "r-turma" && (
              <div className="space-y-5">
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="space-y-1 text-xs font-semibold text-gray-600">
                    <span>Ano letivo</span>
                    <select
                      value={anoTurmasLista}
                      onChange={(event) => {
                        setAnoTurmasLista(event.target.value);
                        setUnidadeTurmasLista("");
                      }}
                      disabled={carregandoAnos || anosLetivos.length === 0}
                      className={field}
                    >
                      <option value="">Selecione o ano</option>
                      {anosLetivos.map((ano) => <option key={ano} value={ano}>{ano}</option>)}
                    </select>
                  </label>
                  <label className="space-y-1 text-xs font-semibold text-gray-600">
                    <span>Unidade</span>
                    <select
                      value={unidadeTurmasLista}
                      onChange={(event) => setUnidadeTurmasLista(event.target.value)}
                      disabled={!anoTurmasLista}
                      className={`${field} disabled:opacity-50`}
                    >
                      <option value="">Selecione a unidade</option>
                      {unidadesPermitidas.map((unidade) => <option key={unidade} value={unidade}>{unidade}</option>)}
                    </select>
                  </label>
                </div>
                {anoTurmasLista && unidadeTurmasLista && (
                  <>
                    <div className="mb-3 flex items-center gap-3 rounded-xl border border-gray-200 bg-gray-50 px-4 py-3">
                      <Search size={18} className="text-gray-400" />
                      <input value={busca} onChange={(event) => setBusca(event.target.value)} placeholder="Buscar turma..." className="flex-1 bg-transparent text-[16px] outline-none" />
                    </div>
                    <div className="flex max-h-[50vh] flex-col gap-2 overflow-y-auto">
                      {turmasVisiveisLista.map((turma) => (
                        <ItemLista
                          key={turma.id}
                          titulo={turma.turma}
                          subtitulo={`${turma.serie} · ${turma.turno === "M" ? "Manhã" : "Tarde"}`}
                          editar={() => abrirEditor("turma", [
                            { id: "turma", label: "Nome da turma", value: turma.turma },
                            { id: "serie", label: "Série", value: turma.serie },
                            { id: "turno", label: "Turno", tipo: "select", value: turma.turno || "M", opcoes: [["M", "Manhã"], ["T", "Tarde"]] },
                          ], async (valores) => {
                            await updateDoc(doc(db, "turmas_escolares", turma.id), {
                              turma: valores.turma.trim(),
                              serie: valores.serie.trim(),
                              turno: valores.turno,
                            });
                          }, anoTurmasLista, { tipo: "turma" })}
                          excluir={() => excluirTurma(turma, anoTurmasLista)}
                        />
                      ))}
                      {turmasVisiveisLista.length === 0 && (
                        <Vazio>
                          {carregandoListaPaginada
                            ? "Carregando turmas…"
                            : erroListaPaginada || "Nenhuma turma encontrada nesta unidade e ano."}
                        </Vazio>
                      )}
                    </div>
                    <ControlesPaginacaoLista
                      loading={carregandoListaPaginada}
                      error={erroListaPaginada}
                      hasMore={turmasVisiveisLista.length < turmasRemover.length || temMaisItensListaPaginada}
                      onLoadMore={carregarMaisTurmasLista}
                      onRetry={recarregarListaPaginada}
                    />
                  </>
                )}
              </div>
            )}

            {tela === "r-usuario" && (<div className="space-y-5"><div className="mb-3 flex items-center gap-3 rounded-xl border border-gray-200 bg-gray-50 px-4 py-3"><Search size={18} className="text-gray-400" /><input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar usuário..." className="flex-1 bg-transparent text-[16px] outline-none" /></div><div className="flex max-h-[50vh] flex-col gap-2 overflow-y-auto">{usuariosRemover.map((u) => <ItemLista key={u.id} titulo={u.nome || "Sem nome"} subtitulo={`${u.email || "—"}${unidadesDoUsuario(u).length ? ` · ${unidadesDoUsuario(u).join(", ")}` : ""}`} excluir={() => excluirUsuario(u)} />)}{usuariosRemover.length === 0 && <Vazio>Nenhum usuário encontrado.</Vazio>}{temMaisUsuarios && <div ref={sentinelaUsuariosRef} className="flex min-h-10 items-center justify-center py-3 text-xs text-gray-400">{carregandoMaisUsuarios ? "Carregando mais usuários..." : busca.trim() ? <button type="button" onClick={() => carregarPaginaUsuarios()} className="font-semibold underline">Buscar em mais usuários</button> : "Role para carregar mais usuários"}</div>}</div></div>)}

            {tela === "r-unidade" && (
              <div className="space-y-5">
                <div className="mb-3 flex items-center gap-3 rounded-xl border border-gray-200 bg-gray-50 px-4 py-3">
                  <Search size={18} className="text-gray-400" />
                  <input
                    value={busca}
                    onChange={(event) => setBusca(event.target.value)}
                    placeholder="Buscar unidade..."
                    className="flex-1 bg-transparent text-[16px] outline-none"
                  />
                </div>
                <div className="flex max-h-[50vh] flex-col gap-2 overflow-y-auto">
                  {unidadesDaPagina.map((unidade) => {
                    const expandida = unidadeExpandida === unidade.nome;
                    return (
                      <div key={unidade.id} className="border-b border-gray-100">
                        <ItemLista
                          titulo={unidade.nome}
                          subtitulo={expandida ? "Turmas desta unidade" : "Abrir para ver e editar turmas"}
                          onClick={() => setUnidadeExpandida(expandida ? null : unidade.nome)}
                          editar={() => abrirEditorUnidade(unidade)}
                          excluir={() => excluirUnidadeCompleta(unidade)}
                          desabilitado={salvando}
                        />
                        {expandida && (
                          <div className="mt-2 space-y-1 px-3 pb-2">
                            {carregandoTurmasUnidade && !turmasUnidadeVisiveis.length ? (
                              <p className="py-3 text-xs text-gray-500">Carregando turmas…</p>
                            ) : turmasUnidadeVisiveis.length ? (
                              turmasUnidadeVisiveis.map((turma) => (
                                <ItemLista
                                  key={turma.id}
                                  titulo={turma.turma}
                                  subtitulo={`${turma.serie || "Série não informada"} · ${turma.turno === "M" ? "Manhã" : turma.turno === "T" ? "Tarde" : "Turno não informado"}`}
                                  editar={() => abrirEditor("turma", [
                                    { id: "turma", label: "Nome da turma", value: turma.turma },
                                    { id: "serie", label: "Série", value: turma.serie },
                                    { id: "turno", label: "Turno", tipo: "select", value: turma.turno || "M", opcoes: [["M", "Manhã"], ["T", "Tarde"]] },
                                  ], async (valores) => updateDoc(doc(db, "turmas_escolares", turma.id), {
                                    turma: valores.turma.trim(),
                                    serie: valores.serie.trim(),
                                    turno: valores.turno,
                                  }), anoLetivo, { tipo: "turma" })}
                                  excluir={() => excluirTurma(turma)}
                                />
                              ))
                            ) : (
                              <p className="py-3 text-xs text-gray-500">{erroTurmasUnidade || "Nenhuma turma cadastrada."}</p>
                            )}
                            <ControlesPaginacaoLista
                              loading={carregandoTurmasUnidade}
                              error={erroTurmasUnidade}
                              hasMore={temMaisTurmasUnidade || turmasUnidade.length > limiteTurmasUnidade}
                              onLoadMore={carregarProximoLoteTurmasUnidade}
                              onRetry={recarregarTurmasUnidade}
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {unidadesDaPagina.length === 0 && (
                    <Vazio>
                      {carregandoListaPaginada
                        ? "Carregando unidades…"
                        : erroListaPaginada || "Nenhuma unidade nesta página."}
                    </Vazio>
                  )}
                </div>
                {(totalPaginasUnidades > 1 || temMaisItensListaPaginada || erroListaPaginada) && (
                  erroListaPaginada ? (
                    <div role="alert" className="flex items-center justify-between gap-3 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">
                      <span>{erroListaPaginada}</span>
                      <button type="button" onClick={recarregarListaPaginada} className="shrink-0 font-semibold underline">
                        Tentar novamente
                      </button>
                    </div>
                  ) : (
                    <nav aria-label="Paginação de unidades" className="flex items-center justify-center gap-3 border-t border-gray-100 pt-4">
                      <button
                        type="button"
                        disabled={paginaUnidades <= 1 || carregandoListaPaginada}
                        onClick={() => setPaginaUnidades((pagina) => Math.max(1, pagina - 1))}
                        className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <ChevronLeft size={16} /> Anterior
                      </button>
                      <span className="text-sm font-medium text-gray-500">
                        Página {paginaUnidades} de {Math.max(totalPaginasUnidades, temMaisItensListaPaginada ? paginaUnidades + 1 : 1)}
                      </span>
                      <button
                        type="button"
                        disabled={(!temMaisItensListaPaginada && paginaUnidades >= totalPaginasUnidades) || carregandoListaPaginada}
                        onClick={() => setPaginaUnidades((pagina) => pagina + 1)}
                        className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        Próxima <ChevronRight size={16} />
                      </button>
                    </nav>
                  )
                )}
              </div>
            )}

            {tela === "r-materia" && (<div className="space-y-5"><div className="mb-3 flex items-center gap-3 rounded-xl border border-gray-200 bg-gray-50 px-4 py-3"><Search size={18} className="text-gray-400" /><input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar matéria..." className="flex-1 bg-transparent text-sm outline-none" /></div><div className="flex max-h-[50vh] flex-col gap-2 overflow-y-auto">{carregandoMaterias ? <Vazio>Carregando matérias...</Vazio> : materias.filter((materia) => filtra(materia.nome, materia.key)).length === 0 ? <Vazio>Nenhuma matéria encontrada.</Vazio> : materias.filter((materia) => filtra(materia.nome, materia.key)).map((materia) => (<ItemLista key={materia.key} titulo={materia.nome} subtitulo="Matéria" editar={() => abrirEditor("matéria", [{ id: "nome", label: "Nome da matéria", value: materia.nome }], async (valores) => updateDoc(doc(db, "materias_db", materia.id || materia.key), { nome: valores.nome.trim() }), anoLetivo)} excluir={() => excluirMateria(materia)} desabilitado={salvando} />))}</div></div>)}

            {tela === "r-segmento" && (
              <div className="space-y-5">
                <div className="mb-3 flex items-center gap-3 rounded-xl border border-gray-200 bg-gray-50 px-4 py-3">
                  <Search size={18} className="text-gray-400" />
                  <input
                    value={busca}
                    onChange={(event) => setBusca(event.target.value)}
                    placeholder="Buscar série ou segmento..."
                    className="flex-1 bg-transparent text-sm outline-none"
                  />
                </div>
                <div className="flex max-h-[50vh] flex-col gap-2 overflow-y-auto">
                  {segmentosDaPagina.filter((segmento) => filtra(segmento.nome, segmento.id)).length === 0
                    ? <Vazio>{carregandoListaPaginada ? "Carregando segmentos…" : "Nenhum segmento nesta página."}</Vazio>
                    : segmentosDaPagina.filter((segmento) => filtra(segmento.nome, segmento.id)).map((segmento) => (
                      <ItemLista
                        key={segmento.id}
                        titulo={segmento.nome}
                        subtitulo="Série / Segmento"
                        editar={() => {
                          abrirEditor(
                            "segmento",
                            [{ id: "nome", label: "Nome do segmento", value: segmento.nome }],
                            async (valores) => {
                              await renomearSegmento(segmento.id, segmento.nome, valores.nome, null);
                            },
                            anoLetivo,
                            { tipo: "segmento" }
                          );
                        }}
                        excluir={() => handleExcluirSegmento(segmento.id, segmento.nome)}
                      />
                    ))}
                </div>
                {erroListaPaginada && (
                  <div role="alert" className="flex items-center justify-between gap-3 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">
                    <span>{erroListaPaginada}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setPaginaSegmentos(1);
                        recarregarListaPaginada();
                      }}
                      className="shrink-0 font-semibold underline"
                    >
                      Tentar novamente
                    </button>
                  </div>
                )}
                {(totalPaginasSegmentos > 1 || temMaisItensListaPaginada) && (
                  <nav aria-label="Paginação de segmentos" className="flex items-center justify-center gap-3 border-t border-gray-100 pt-4">
                    <button
                      type="button"
                      disabled={paginaSegmentos <= 1 || carregandoListaPaginada}
                      onClick={() => irParaPaginaSegmentos(paginaSegmentos - 1)}
                      className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ChevronLeft size={16} /> Anterior
                    </button>
                    <span className="text-sm font-medium text-gray-500">
                      Página {paginaSegmentos} de {totalPaginasSegmentos}
                    </span>
                    <button
                      type="button"
                      disabled={(!temMaisItensListaPaginada && paginaSegmentos >= totalPaginasSegmentos) || carregandoListaPaginada}
                      onClick={() => irParaPaginaSegmentos(paginaSegmentos + 1)}
                      className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Próxima <ChevronRight size={16} />
                    </button>
                  </nav>
                )}
              </div>
            )}

            {tela === "r-sincronismo" && !editandoSincronismo && (
              <div className="space-y-5">
                <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_12rem_12rem]">
                  <div className="flex items-center gap-3 rounded-xl border border-gray-200 bg-gray-50 px-4 py-3">
                    <Search size={18} className="text-gray-400" />
                    <input
                      value={busca}
                      onChange={(event) => setBusca(event.target.value)}
                      placeholder="Buscar sincronismo..."
                      className="flex-1 bg-transparent text-sm outline-none"
                    />
                  </div>
                  <select
                    value={anoSincronismoFiltro}
                    onChange={(event) => setAnoSincronismoFiltro(event.target.value)}
                    aria-label="Filtrar sincronismos por ano"
                    className={field}
                  >
                    {anosSincronismos.map((ano) => <option key={ano} value={ano}>{ano}</option>)}
                    {sincronismosAtuais.some((item) => !String(item.ano ?? "").trim()) && (
                      <option value="sem-ano">Sem ano</option>
                    )}
                  </select>
                  <select
                    value={filtroUnidadesSincronismo}
                    onChange={(event) => {
                      setFiltroUnidadesSincronismo(event.target.value);
                      setPaginaSincronismos(1);
                    }}
                    aria-label="Filtrar sincronismos por forma de unidade"
                    className={field}
                  >
                    <option value="todos">Todas as formas</option>
                    <option value="todas">Todas as unidades</option>
                    <option value="uma">Somente uma unidade</option>
                    <option value="selecionadas">Unidades escolhidas</option>
                    <option value="todasMenos">Todas menos uma</option>
                  </select>
                </div>
                <div className="flex max-h-[50vh] flex-col gap-2 overflow-y-auto">
                  {sincronismosVisiveis.length === 0
                    ? <Vazio>{sincronismosAtuais.length ? "Nenhum sincronismo corresponde à busca ou ao ano." : "Nenhum sincronismo encontrado."}</Vazio>
                    : sincronismosVisiveis.map((item) => (
                        <ItemLista
                          key={item.id}
                          titulo={item.nome}
                          subtitulo={`${item.materiaNome || item.materia} · ${item.ano}`}
                          editar={() => abrirEditorSincronismo(item)}
                          excluir={() => excluirSincronismo(item)}
                          desabilitado={salvando}
                        />
                      ))}
                </div>
                {(totalPaginasSincronismos > 1 || temMaisItensListaPaginada) && (
                  <nav aria-label="Paginação de sincronismos" className="flex items-center justify-center gap-3 border-t border-gray-100 pt-4">
                    <button
                      type="button"
                      disabled={paginaSincronismos <= 1 || carregandoListaPaginada}
                      onClick={() => carregarPaginaSincronismos(paginaSincronismos - 1)}
                      className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ChevronLeft size={16} /> Anterior
                    </button>
                    <span className="text-sm font-medium text-gray-500">
                      Página {paginaSincronismos} de {totalPaginasSincronismos}
                    </span>
                    <button
                      type="button"
                      disabled={(!temMaisItensListaPaginada && paginaSincronismos >= totalPaginasSincronismos) || carregandoListaPaginada}
                      onClick={() => carregarPaginaSincronismos(paginaSincronismos + 1)}
                      className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Próxima <ChevronRight size={16} />
                    </button>
                  </nav>
                )}
              </div>
            )}

            {tela === "r-calendario" && (<div className="space-y-5"><div className="mb-3 flex items-center gap-3 rounded-xl border border-gray-200 bg-gray-50 px-4 py-3"><Search size={18} className="text-gray-400" /><input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar calendário..." className="flex-1 bg-transparent text-sm outline-none" /></div>            <div className="flex max-h-[50vh] flex-col gap-2 overflow-y-auto">{calendariosAtuais.filter((c) => filtra(c.nome, c.inicio, c.fim)).length === 0 ? <Vazio>Nenhum calendário encontrado.</Vazio> : calendariosAtuais.filter((c) => filtra(c.nome, c.inicio, c.fim)).map((c) => (<ItemLista key={c.id} titulo={c.nome} subtitulo={`${fmt(c.inicio)} até ${fmt(c.fim)}`} editar={() => abrirEditor("calendário", [{ id: "nome", label: "Nome", value: c.nome }, { id: "inicio", label: "Data inicial", tipo: "date", value: c.inicio }, { id: "fim", label: "Data final", tipo: "date", value: c.fim }], async (v) => { if (!v.inicio || !v.fim) throw new Error("Preencha as duas datas do calendário."); if (v.fim < v.inicio) throw new Error("A data final deve ser posterior à inicial."); if (v.inicio.slice(0, 4) !== v.fim.slice(0, 4)) throw new Error("As datas do calendário devem pertencer ao mesmo ano."); await updateDoc(doc(db, "calendarios", c.id), { nome: v.nome.trim(), inicio: v.inicio, fim: v.fim }); })} excluir={() => excluirCalendario(c)} />))}</div></div>)}

            {tela === "r-excecao" && !calSel && (<div className="space-y-5"><p className="mb-3 text-sm text-gray-500">Escolha o calendário:</p>{listaCalendarios}</div>)}

            {tela === "r-excecao" && calSel && (
              <div className="space-y-5">
                <div className="flex items-center gap-3 rounded-xl border border-gray-200 bg-gray-50 px-4 py-3">
                  <Search size={18} className="text-gray-400" />
                  <input
                    value={busca}
                    onChange={(event) => setBusca(event.target.value)}
                    placeholder="Buscar por motivo, unidade, série ou turma..."
                    className="flex-1 bg-transparent text-sm outline-none"
                  />
                </div>
                {excecoesFiltradas.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <label className="flex cursor-pointer items-center gap-2 text-sm text-gray-700">
                      <input
                        type="checkbox"
                        checked={todasExcecoesVisiveisSelecionadas}
                        onChange={(event) => setExcecoesSelecionadas((atuais) => {
                          const proximas = new Set(atuais);
                          if (event.target.checked) excecoesFiltradas.forEach((item) => proximas.add(item.id));
                          else excecoesFiltradas.forEach((item) => proximas.delete(item.id));
                          return proximas;
                        })}
                        className="h-4 w-4 accent-black"
                      />
                      Selecionar todas as listadas
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => removerExcecoes(excecoesSelecionadasVisiveis.map((item) => item.id))}
                        disabled={!excecoesSelecionadasVisiveis.length || salvando || !podeTurma}
                        className="rounded-lg bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Excluir selecionadas ({excecoesSelecionadasVisiveis.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => removerExcecoes([], true)}
                        disabled={salvando || !podeTurma}
                        className="rounded-lg border border-rose-200 px-3 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Excluir todas
                      </button>
                    </div>
                  </div>
                )}
                <div className="max-h-[50vh] overflow-y-auto">
                  {excecoesFiltradas.length === 0
                    ? <Vazio>Nenhuma exceção neste calendário.</Vazio>
                    : excecoesFiltradas.map((e) => (
                      <ItemLista
                        key={e.id}
                        leading={(
                          <input
                            type="checkbox"
                            checked={excecoesSelecionadas.has(e.id)}
                            onChange={(event) => setExcecoesSelecionadas((atuais) => {
                              const proximas = new Set(atuais);
                              if (event.target.checked) proximas.add(e.id);
                              else proximas.delete(e.id);
                              return proximas;
                            })}
                            aria-label={`Selecionar exceção ${e.motivo}`}
                            className="h-4 w-4 shrink-0 accent-black"
                          />
                        )}
                        titulo={`${fmt(e.dataInicio)}${e.dataFim && e.dataFim !== e.dataInicio ? ` até ${fmt(e.dataFim)}` : ""}`}
                        subtitulo={`${e.motivo} · ${unidadeDaExcecao(e) || "Todas as unidades"} · ${e.tipo === "todas" ? "Toda a unidade" : e.tipo === "serie" ? e.serie : e.turma}`}
                        editar={() => abrirEditor("exceção", [
                          { id: "dataInicio", label: "Data inicial", tipo: "date", value: e.dataInicio },
                          { id: "dataFim", label: "Data final", tipo: "date", value: e.dataFim || e.dataInicio },
                          { id: "motivo", label: "Motivo", value: e.motivo },
                        ], async (v) => updateDoc(doc(db, "calendarios", calSel.id), {
                          excecoes: (calSel.excecoes || []).map((item) => item === e
                            ? { ...item, dataInicio: v.dataInicio, dataFim: v.dataFim, motivo: v.motivo.trim() }
                            : item),
                        }))}
                        excluir={() => removerExcecao(e.id)}
                        desabilitado={salvando}
                      />
                    ))}
                </div>
              </div>
            )}

            {tela === "ver-sincronismo" && (
              <div className="w-full space-y-4">
                <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_12rem_12rem]">
                  <div className="flex items-center gap-3 rounded-xl border border-gray-200 bg-[#f7f7f7] px-4">
                    <Search size={18} className="shrink-0 text-gray-400" />
                    <input value={busca} onChange={(event) => setBusca(event.target.value)} placeholder="Buscar sincronismo..." className="min-h-12 w-full bg-transparent text-sm text-gray-900 outline-none placeholder:text-gray-400" />
                  </div>
                  <select
                    value={anoSincronismoFiltro}
                    onChange={(event) => setAnoSincronismoFiltro(event.target.value)}
                    aria-label="Filtrar sincronismos por ano"
                    className={field}
                  >
                    {anosSincronismos.map((ano) => <option key={ano} value={ano}>{ano}</option>)}
                    {sincronismosAtuais.some((item) => !String(item.ano ?? "").trim()) && (
                      <option value="sem-ano">Sem ano</option>
                    )}
                  </select>
                  <select
                    value={filtroUnidadesSincronismo}
                    onChange={(event) => {
                      setFiltroUnidadesSincronismo(event.target.value);
                      setPaginaSincronismos(1);
                    }}
                    aria-label="Filtrar sincronismos por forma de unidade"
                    className={field}
                  >
                    <option value="todos">Todas as formas</option>
                    <option value="todas">Todas as unidades</option>
                    <option value="uma">Somente uma unidade</option>
                    <option value="selecionadas">Unidades escolhidas</option>
                    <option value="todasMenos">Todas menos uma</option>
                  </select>
                </div>
                <div className="max-h-[55vh] divide-y divide-gray-200 overflow-y-auto">
                  {sincronismosVisiveis.length === 0
                    ? <Vazio>{sincronismosAtuais.length ? "Nenhum sincronismo corresponde à busca ou ao ano." : "Nenhum sincronismo cadastrado."}</Vazio>
                    : sincronismosVisiveis.map((item) => (
                      <button key={item.id} type="button" onClick={() => { onNavigate?.({ key: item.materia, ano: item.ano, syncId: item.id }); onClose(); }} className="flex min-h-[76px] w-full items-center gap-4 px-2 py-4 text-left transition-colors hover:bg-gray-50">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gray-100 text-gray-700"><Eye size={18} /></span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-gray-900">{item.nome}</span>
                          <span className="mt-1 block truncate text-sm text-gray-500">{item.materiaNome || item.materia} · {item.ano}</span>
                        </span>
                        <ChevronRight size={18} className="shrink-0 text-gray-400" />
                      </button>
                    ))}
                </div>
                {(totalPaginasSincronismos > 1 || temMaisItensListaPaginada) && (
                  <nav aria-label="Paginação de sincronismos" className="flex items-center justify-center gap-3 border-t border-gray-100 pt-4">
                    <button
                      type="button"
                      disabled={paginaSincronismos <= 1 || carregandoListaPaginada}
                      onClick={() => carregarPaginaSincronismos(paginaSincronismos - 1)}
                      className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ChevronLeft size={16} /> Anterior
                    </button>
                    <span className="text-sm font-medium text-gray-500">
                      Página {paginaSincronismos} de {totalPaginasSincronismos}
                    </span>
                    <button
                      type="button"
                      disabled={(!temMaisItensListaPaginada && paginaSincronismos >= totalPaginasSincronismos) || carregandoListaPaginada}
                      onClick={() => carregarPaginaSincronismos(paginaSincronismos + 1)}
                      className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Próxima <ChevronRight size={16} />
                    </button>
                  </nav>
                )}
              </div>
            )}

            {tela === "segmento" && (
              <div className="w-full space-y-8">
                <section className="max-w-3xl">
                  <Label>Nome do segmento / série</Label>
                  <input autoFocus value={novoSegmento} onChange={(event) => setNovoSegmento(event.target.value)} placeholder="Ex.: 1ª série Ensino Médio" className={field} />
                  <p className="mt-2 text-sm leading-6 text-gray-500">Cadastre uma série ou segmento para usar nas turmas.</p>
                </section>
                <div className="flex justify-end border-t border-gray-200 pt-5">
                  <button type="button" onClick={adicionarSegmento} disabled={salvando || !novoSegmento.trim()} className={`${btnPrimary} md:w-auto`}><Layers size={16} />{salvando ? "Salvando..." : "Cadastrar segmento"}</button>
                </div>
              </div>
            )}

            {editor && (
              <section className="mt-6 space-y-4 border-t border-gray-200 pt-6">
                <div>
                  <h3 className="text-base font-bold text-gray-900">Editar {editor.titulo}</h3>
                  <p className="mt-1 text-xs text-gray-500">Atualize os campos e salve as alterações.</p>
                </div>
                {editor.campos.map((campo) => (
                  <label key={campo.id} className="block">
                    <Label>{campo.label}</Label>
                    {campo.tipo === "select" ? (
                      <select
                        value={valoresEditor[campo.id] ?? ""}
                        onChange={(event) => setValoresEditor((atuais) => ({ ...atuais, [campo.id]: event.target.value }))}
                        className={field}
                      >
                        {campo.opcoes.map(([valor, rotulo]) => <option key={valor} value={valor}>{rotulo}</option>)}
                      </select>
                    ) : (
                      <input
                        type={campo.tipo || "text"}
                        value={valoresEditor[campo.id] ?? ""}
                        onChange={(event) => setValoresEditor((atuais) => ({ ...atuais, [campo.id]: event.target.value }))}
                        className={field}
                      />
                    )}
                  </label>
                ))}
                {editor.tipo === "unidade" && (
                  <section className="space-y-4 rounded-xl border border-gray-200 p-4">
                    <div>
                      <h4 className="text-sm font-bold text-gray-900">Segmentos disponíveis nesta unidade</h4>
                      <p className="mt-1 text-xs leading-5 text-gray-500">
                        Marque para atribuir e desmarque para remover o segmento desta unidade. As outras unidades não serão alteradas.
                      </p>
                    </div>
                    {carregandoSegmentosEdicao ? (
                      <p className="text-sm text-gray-500">Carregando segmentos...</p>
                    ) : erroSegmentosEdicao ? (
                      <p role="alert" className="text-sm text-rose-700">{erroSegmentosEdicao}</p>
                    ) : segmentosCarregados.length === 0 ? (
                      <p className="text-sm text-gray-500">Nenhum segmento cadastrado neste ano letivo.</p>
                    ) : (
                      <div className="grid max-h-56 grid-cols-1 gap-x-6 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
                        {segmentosCarregados.map((segmento) => {
                          const marcado = editor.segmentos.includes(segmento.id);
                          return (
                            <label key={segmento.id} className="flex min-h-11 cursor-pointer items-center gap-3 border-b border-gray-100 px-2 py-2 text-sm text-gray-700">
                              <input
                                type="checkbox"
                                checked={marcado}
                                onChange={() => setEditor((atual) => ({
                                  ...atual,
                                  segmentos: marcado
                                    ? atual.segmentos.filter((id) => id !== segmento.id)
                                    : [...atual.segmentos, segmento.id],
                                }))}
                                className="h-4 w-4 accent-black"
                              />
                              {segmento.nome}
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </section>
                )}
                {editor.tipo === "sincronismo" && (
                  <section className="space-y-4 rounded-xl border border-gray-200 p-4">
                    <div>
                      <h4 className="text-sm font-bold text-gray-900">Unidades disponíveis</h4>
                      <p className="mt-1 text-xs text-gray-500">Escolha onde este sincronismo poderá ser consultado.</p>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {[
                        ["todas", "Todas"],
                        ["uma", "Somente uma"],
                        ["selecionadas", "Escolher várias"],
                        ["todasMenos", "Todas menos uma"],
                      ].map(([valor, rotulo]) => (
                        <label key={valor} className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border px-3 py-3 text-sm font-medium ${editor.unidades.modo === valor ? "border-gray-900 bg-gray-900 text-white" : "border-gray-200 bg-white text-gray-700"}`}>
                          <input
                            type="radio"
                            name="modo-unidades-sincronismo"
                            checked={editor.unidades.modo === valor}
                            onChange={() => setEditor((atual) => ({
                              ...atual,
                              unidades: { ...atual.unidades, modo: valor },
                            }))}
                            className="accent-black"
                          />
                          {rotulo}
                        </label>
                      ))}
                    </div>
                    {editor.unidades.modo === "uma" && (
                      <select
                        value={editor.unidades.unidadeUnica}
                        onChange={(event) => setEditor((atual) => ({
                          ...atual,
                          unidades: { ...atual.unidades, unidadeUnica: event.target.value },
                        }))}
                        className={field}
                      >
                        <option value="">Selecione a unidade</option>
                        {todasUnidades.map((unidade) => <option key={unidade} value={unidade}>{unidade}</option>)}
                      </select>
                    )}
                    {editor.unidades.modo === "todasMenos" && (
                      <select
                        value={editor.unidades.unidadeExcluida}
                        onChange={(event) => setEditor((atual) => ({
                          ...atual,
                          unidades: { ...atual.unidades, unidadeExcluida: event.target.value },
                        }))}
                        className={field}
                      >
                        <option value="">Unidade que ficará de fora</option>
                        {todasUnidades.map((unidade) => <option key={unidade} value={unidade}>{unidade}</option>)}
                      </select>
                    )}
                    {editor.unidades.modo === "selecionadas" && (
                      <div className="grid max-h-48 grid-cols-1 gap-x-6 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
                        {todasUnidades.map((unidade) => {
                          const marcado = editor.unidades.selecionadas.includes(unidade);
                          return (
                            <label key={unidade} className="flex min-h-11 cursor-pointer items-center gap-3 border-b border-gray-100 px-2 py-2 text-sm text-gray-700">
                              <input
                                type="checkbox"
                                checked={marcado}
                                onChange={() => setEditor((atual) => ({
                                  ...atual,
                                  unidades: {
                                    ...atual.unidades,
                                    selecionadas: marcado
                                      ? atual.unidades.selecionadas.filter((nome) => nome !== unidade)
                                      : [...atual.unidades.selecionadas, unidade],
                                  },
                                }))}
                                className="h-4 w-4 accent-black"
                              />
                              {unidade}
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </section>
                )}
                {editor.tipo === "sincronismo" && (
                  <section className="space-y-3 rounded-xl border border-gray-200 p-4">
                    <div>
                      <h4 className="text-sm font-bold text-gray-900">Segmentos por guia</h4>
                      <p className="mt-1 text-xs text-gray-500">Marque para atribuir e desmarque para remover um segmento.</p>
                    </div>
                    {editor.guias.length === 0 ? (
                      <p className="text-sm text-amber-800">Este sincronismo não possui guias cadastradas para editar segmentos.</p>
                    ) : (
                      <div className="max-h-[45vh] space-y-3 overflow-y-auto">
                        {editor.guias.map((guia) => (
                          <div key={guia.id} className="rounded-lg border border-gray-100 p-3">
                            <p className="mb-2 truncate text-sm font-semibold text-gray-900">{guia.nome}</p>
                            <div className="grid grid-cols-1 gap-x-4 sm:grid-cols-2 lg:grid-cols-3">
                              {editor.opcoesSegmento.map((segmento) => {
                                const marcado = guia.segmentos.includes(segmento);
                                return (
                                  <label key={segmento} className="flex min-h-10 cursor-pointer items-center gap-2 border-b border-gray-100 px-2 py-2 text-sm text-gray-700">
                                    <input
                                      type="checkbox"
                                      checked={marcado}
                                      onChange={() => setEditor((atual) => ({
                                        ...atual,
                                        guias: atual.guias.map((item) => item.id !== guia.id
                                          ? item
                                          : {
                                            ...item,
                                            segmentos: marcado
                                              ? item.segmentos.filter((nome) => nome !== segmento)
                                              : [...item.segmentos, segmento],
                                          }),
                                      }))}
                                      className="h-4 w-4 accent-black"
                                    />
                                    {segmento}
                                  </label>
                                );
                              })}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                )}
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setEditor(null)} className="rounded-xl border border-gray-200 px-4 py-2 text-sm font-semibold text-gray-600 hover:bg-gray-50">Cancelar</button>
                  <button
                    type="button"
                    onClick={salvarEditor}
                    disabled={salvando || (editor.tipo === "unidade" && (!editor.segmentosInicializados || carregandoSegmentosEdicao || Boolean(erroSegmentosEdicao)))}
                    className={`${btnPrimary} w-auto px-5 py-2.5`}
                  >
                    {salvando ? "Salvando..." : "Salvar alterações"}
                  </button>
                </div>
              </section>
            )}
            {collectionDaLista && tela !== "r-turma" && tela !== "r-segmento" && (
              <ControlesPaginacaoLista
                loading={carregandoListaPaginada}
                error={erroListaPaginada}
                hasMore={temMaisItensListaPaginada}
                onLoadMore={carregarMaisItensListaPaginada}
                onRetry={recarregarListaPaginada}
              />
            )}
          </div>}
        </div>
      </BottomSheetShell>
    );
  }

  return (
    <div className={`${inline ? "min-h-full w-full" : "fixed inset-0 z-[200] overflow-y-auto"} flex flex-col bg-white animate-fade-in`}>
      <div className="mx-auto flex w-full max-w-[1100px] flex-1 flex-col p-5">
        
        {/* CABEÇALHO */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#111]">
              Opções
            </h1>
            <p className="text-gray-500 text-sm mt-1">
              Escolha o que deseja fazer na sua escola.
            </p>
          </div>
          
          <div className="relative w-full sm:w-[320px]">
            <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" />
            <input 
              type="text" 
              placeholder="Procurar" 
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              className="w-full bg-white border border-gray-200 rounded-xl pl-11 pr-4 py-2.5 text-sm outline-none focus:border-gray-400 focus:ring-1 focus:ring-gray-400 transition-all shadow-sm"
            />
          </div>
        </div>

        {sucesso && <div className="mb-6 flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700"><CheckCircle2 size={16} /> {sucesso}</div>}
        {erro && <div className="mb-6 rounded-xl bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">{erro}</div>}

        {usarCarrosselDestaques && destaquesAdminNucleo.length > 0 && (
          <div className="mb-10">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#111]">Destaques</h2>
              <div className="flex items-center gap-1">
                <button type="button" onClick={scrollEsquerda} aria-label="Destaques anteriores" className="flex h-9 w-9 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-500 hover:bg-gray-50">
                  <ChevronLeft size={19} />
                </button>
                <button type="button" onClick={scrollDireita} aria-label="Próximos destaques" className="flex h-9 w-9 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-500 hover:bg-gray-50">
                  <ChevronRight size={19} />
                </button>
              </div>
            </div>
            <div ref={scrollRef} className="flex snap-x gap-4 overflow-x-auto pb-4 hide-scrollbar">
              {destaquesAdminNucleo.map((a) => {
                const Icon = a.icon;
                return (
                  <button
                    type="button"
                    key={a.id}
                    onClick={() => ir(a.id)}
                    className="relative h-[140px] w-[200px] shrink-0 snap-start overflow-hidden rounded-2xl border border-black/10 text-left"
                  >
                    <img src={proximaImagemDashboard()} alt="" className="absolute inset-0 h-full w-full object-cover" />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent" />
                    <div className="absolute bottom-2 left-2 right-2 overflow-hidden rounded-xl border border-white/20 bg-black/40 px-3 py-2 text-white backdrop-blur-xl">
                      <span className="flex items-center gap-2">
                        <Icon size={16} strokeWidth={1.8} className="shrink-0" />
                        <span className="truncate text-sm font-semibold">{a.label}</span>
                      </span>
                      <span className="mt-1 flex items-center gap-1 text-xs font-semibold text-white/90">
                        Acessar <ChevronRight size={13} />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#111]">
              {modo === "remover" ? "Editar ou remover" : "Para você"}
            </h2>
            {usarCarrosselGerencial && (
              <div className="flex items-center gap-1">
                <button type="button" onClick={scrollEsquerda} aria-label="Opções anteriores" className="flex h-9 w-9 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-500 hover:bg-gray-50">
                  <ChevronLeft size={19} />
                </button>
                <button type="button" onClick={scrollDireita} aria-label="Próximas opções" className="flex h-9 w-9 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-500 hover:bg-gray-50">
                  <ChevronRight size={19} />
                </button>
              </div>
            )}
          </div>

          {usarCarrosselGerencial ? (
            <div ref={scrollRef} className="flex snap-x gap-4 overflow-x-auto pb-4 hide-scrollbar">
              {servicosMenu.map((a) => {
                const Icon = a.icon;
                return (
                  <article
                    key={a.id}
                    className="flex min-h-[250px] w-[200px] shrink-0 snap-start flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white"
                  >
                    <div className="relative h-[100px] shrink-0 overflow-hidden">
                      <img src={proximaImagemDashboard()} alt="" className="h-full w-full object-cover" />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/35 to-transparent" />
                      <div className="absolute bottom-2 left-2 flex h-9 w-9 items-center justify-center rounded-xl border border-white/40 bg-white/90 text-gray-800 backdrop-blur">
                        <Icon size={18} strokeWidth={1.5} />
                      </div>
                    </div>
                    <div className="flex flex-1 flex-col p-4">
                      <h3 className="text-sm font-semibold text-[#111]">{a.label}</h3>
                      <p className="mt-1 min-h-[60px] text-xs leading-relaxed text-gray-500">
                        {a.desc}
                      </p>
                      <button
                        type="button"
                        onClick={() => ir(a.id)}
                        className="mt-auto w-full rounded-lg bg-black py-2 text-xs font-semibold text-white transition-colors hover:bg-gray-800"
                      >
                        Acessar
                      </button>
                    </div>
                  </article>
                );
              })}
              {servicosMenu.length === 0 && (
                <div className="w-full py-20 text-center text-gray-500">
                  Nenhum resultado encontrado.
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {(usarCarrosselDestaques ? opcoesParaVoce : servicosMenu).map((a) => {
                const Icon = a.icon;
                return (
                  <article
                    key={a.id}
                    className="flex min-h-[220px] flex-col rounded-2xl border border-gray-200 bg-white p-5"
                  >
                    <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-gray-100 bg-gray-50 text-gray-700">
                      <Icon size={24} strokeWidth={1.5} />
                    </div>
                    <h3 className="text-base font-semibold text-[#111]">{a.label}</h3>
                    <p className="mt-2 min-h-[66px] text-sm leading-relaxed text-gray-500">
                      {a.desc}
                    </p>
                    <button
                      type="button"
                      onClick={() => ir(a.id)}
                      className="mt-auto w-full rounded-lg bg-black py-2 text-sm font-semibold text-white transition-colors hover:bg-gray-800"
                    >
                      Acessar
                    </button>
                  </article>
                );
              })}
              {(usarCarrosselDestaques ? opcoesParaVoce.length : servicosMenu.length) === 0 && (
                <div className="col-span-full py-20 text-center text-gray-500">
                  Nenhum resultado encontrado.
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}