import { useState, useEffect, useMemo, useRef } from "react";
import {
  X, ChevronLeft, ChevronRight, Search, Trash2, Upload, CheckCircle2,
  UserPlus, UserMinus, GraduationCap, Building2, CalendarPlus, CalendarX,
  UserCheck, FileSpreadsheet, Layers, PlusCircle, Settings, Eye, Pencil, Save
} from "lucide-react";

import {
  collection, addDoc, doc, getDoc, updateDoc, deleteDoc, serverTimestamp,
  writeBatch, query, onSnapshot, getDocs, where, documentId, limit, orderBy, startAfter,
} from "firebase/firestore";

import { onAuthStateChanged } from "firebase/auth";
import * as XLSX from "xlsx";
import { db, auth } from "../../services/firebase";
import { getCachedData, saveCachedData } from "../../services/cache/cacheService";
import { useTurmas } from "../../hooks/useTurmas";
import { useUnidades } from "../../hooks/useUnidades";
import { useSegmentos } from "../../hooks/useSegmentos";
import { permitirAcaoLocal } from "../../utils/actionRateLimit";
import { useMaterias } from "../../hooks/useMaterias";
import { useBottomSheet } from "../../hooks/useBottomSheet";
import { confirmarAcao } from "../ConfirmSheetProvider";

import CadastrarUsuario from "./users/CadastrarUsuario";
import SyncModal from "./config/SyncModal";
import MateriasModal from "./config/MateriasModal";
import { removerSincronismo } from "../../services/sincronismos";
import { removerMateria } from "../../services/materias";

const TURNOS = ["M", "T"];

const SERIES_FALLBACK = [
  "Infantil 2", "Infantil 3", "Infantil 4", "Infantil 5",
  "1º ano", "2º ano", "3º ano", "4º ano", "5º ano",
  "6º ano", "7º ano", "8º ano", "9º ano",
  "1ª série ENEM e Vestibulares", "2ª série ENEM e Vestibulares",
  "3ª série ENEM e Vestibulares", "Pré-ENEM e Vestibulares",
];

const field =
  "w-full rounded-2xl border border-gray-200 bg-white px-4 py-3 text-[15px] outline-none focus:border-black transition-colors";
const btnPrimary =
  "w-full rounded-full bg-black py-4 font-semibold text-white disabled:opacity-30 transition-all active:scale-[0.98]";

/* ---------- helpers ---------- */

function normalizarNome(nome) {
  const v = nome.trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR");
  return v.charAt(0).toLocaleUpperCase("pt-BR") + v.slice(1);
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
    return l
      .flatMap((i) => (typeof i === "string" ? i.split(",") : []))
      .map((i) => i.trim())
      .filter(Boolean);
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
  const alvo = String(unidade).toLocaleLowerCase("pt-BR");
  return escopo.some((i) => String(i).toLocaleLowerCase("pt-BR") === alvo);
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
  return <p className="mb-2 mt-4 text-sm font-semibold text-gray-600">{children}</p>;
}

function Chip({ ativo, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full px-4 py-2 text-sm font-semibold transition-colors ${
        ativo ? "bg-black text-white" : "bg-[#f2f2f2] text-gray-700 hover:bg-gray-200"
      }`}
    >
      {children}
    </button>
  );
}

function ItemLista({ titulo, subtitulo, onClick, excluir, editar, desabilitado }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-[#f2f2f2] px-4 py-3">
      <button
        type="button"
        onClick={onClick}
        disabled={!onClick}
        className="min-w-0 flex-1 text-left"
      >
        <span className="block truncate font-semibold">{titulo}</span>
        {subtitulo && <span className="block truncate text-sm text-gray-500">{subtitulo}</span>}
      </button>
      {excluir && (
        <button
          type="button"
          onClick={excluir}
          disabled={desabilitado}
          title="Excluir"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-rose-600 disabled:opacity-30 hover:bg-rose-50 transition-colors"
        >
          <Trash2 size={16} />
        </button>
      )}
      {editar && <button type="button" onClick={editar} disabled={desabilitado} title="Editar" aria-label={`Editar ${titulo}`} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-gray-800 disabled:opacity-30 hover:bg-yellow-50"><Pencil size={16} /></button>}
    </div>
  );
}

function Vazio({ children }) {
  return <p className="py-8 text-center text-sm text-gray-400">{children}</p>;
}

/* ---------- componente principal ---------- */

export default function MaisModal({
  onClose, onNavigate, perfilAtivo: _perfilDoPai, unidadesEscopo, onProfileOpen, onUsuarioCadastrado,
}) {
  const { closing, close } = useBottomSheet(onClose);
  const { todas: turmas = [] } = useTurmas();
  const { todasUnidades = [], criarUnidade, excluirUnidade } = useUnidades();
  const { segmentos, criarSegmento, excluirSegmento } = useSegmentos();
  const { materias, carregandoMaterias } = useMaterias();

  const [perfilAtivo, setPerfilAtivo] = useState(null);
  const [perfilCarregando, setPerfilCarregando] = useState(true);

  useEffect(() => {
    let ativo = true;
    const unsub = onAuthStateChanged(auth, async (u) => {
      if (!u) {
        if (ativo) {
          setPerfilAtivo(null);
          setPerfilCarregando(false);
        }
        return;
      }
      try {
        const snap = await getDoc(doc(db, "users", u.uid));
        if (ativo) setPerfilAtivo(snap.exists() ? { id: snap.id, ...snap.data() } : null);
      } catch (e) {
        console.error("Erro ao carregar perfil:", e);
        if (ativo) setPerfilAtivo(null);
      } finally {
        if (ativo) setPerfilCarregando(false);
      }
    });
    return () => {
      ativo = false;
      unsub();
    };
  }, []);

  const cargos = useMemo(() => normalizarCargos(perfilAtivo), [perfilAtivo]);
  const ehAdmin = cargos.includes("admin") || cargos.includes("administrador");
  const ehNucleo = cargos.includes("nucleo");
  const ehRegional = cargos.includes("regional");
  const ehDirecao =
    cargos.includes("diretor") || cargos.includes("direcao") || cargos.includes("coordenador");

  const adminNucleo = ehAdmin || ehNucleo;
  const gerente = adminNucleo || ehRegional || ehDirecao;
  const podeTurma = adminNucleo || ehRegional;

  const unidadesComando = useMemo(() => normalizarUnidadesComando(perfilAtivo), [perfilAtivo]);
  const unidadesDireção = useMemo(() => unidadesDoUsuario(perfilAtivo), [perfilAtivo]);
  const unidadePerfil = useMemo(() => obterUnidadePerfil(perfilAtivo), [perfilAtivo]);

  const unidadesPermitidas = useMemo(() => {
    if (adminNucleo) return todasUnidades;
    if (ehRegional) {
      return todasUnidades.filter((u) => pertenceAoEscopo(u, unidadesComando));
    }
    if (ehDirecao) {
      return todasUnidades.filter((u) => pertenceAoEscopo(u, unidadesDireção));
    }
    return [];
  }, [todasUnidades, adminNucleo, ehRegional, ehDirecao, unidadesComando, unidadesDireção]);

  const turmasPermitidas = useMemo(() => {
    if (adminNucleo) return turmas;
    return turmas.filter((t) => pertenceAoEscopo(t.unidade, unidadesPermitidas));
  }, [turmas, adminNucleo, unidadesPermitidas]);

  /* ---------- navegação e estado ---------- */
  const [modo, setModo] = useState("adicionar");
  const [tela, setTela] = useState(null);
  const [erro, setErro] = useState("");
  const [sucesso, setSucesso] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [busca, setBusca] = useState("");
  const [unidadeExpandida, setUnidadeExpandida] = useState(null);
  const [editor, setEditor] = useState(null);
  const { closing: editorClosing, close: closeEditor } = useBottomSheet(() => setEditor(null), 280, !!editor);
  const [valoresEditor, setValoresEditor] = useState({});

  const [novoSegmento, setNovoSegmento] = useState("");
  const [modoUnidadesSegmento, setModoUnidadesSegmento] = useState("todas");
  const [unidadeUnicaSegmento, setUnidadeUnicaSegmento] = useState("");
  const [unidadesSelecionadasSegmento, setUnidadesSelecionadasSegmento] = useState([]);
  const [novaUnidadeNome, setNovaUnidadeNome] = useState("");
  const [novaTurma, setNovaTurma] = useState({ unidade: "", serie: "", turno: "M", turma: "" });
  const [novoCal, setNovoCal] = useState({ nome: "", inicio: "", fim: "" });

  const fileInputRef = useRef(null);
  const [csvData, setCsvData] = useState([]);
  const [csvErros, setCsvErros] = useState([]);
  const [csvIgnoradas, setCsvIgnoradas] = useState([]);

  const [calendarios, setCalendarios] = useState([]);
  const [sincronismos, setSincronismos] = useState([]);
  const [calSelId, setCalSelId] = useState(null);
  const [unidExc, setUnidExc] = useState("");
  const [excecao, setExcecao] = useState({
    dataInicio: "", dataFim: "", motivo: "", tipo: "todas", serie: "", turma: "",
  });

  const [regionais, setRegionais] = useState([]);
  const [regSel, setRegSel] = useState(null);
  const [unidadesTemp, setUnidadesTemp] = useState([]);

  const [usuarios, setUsuarios] = useState([]);
  const usuariosRef = useRef([]);
  const [carregandoMaisUsuarios, setCarregandoMaisUsuarios] = useState(false);
  const [temMaisUsuarios, setTemMaisUsuarios] = useState(true);
  const metadataUsuariosRef = useRef({});
  const carregandoUsuariosRef = useRef(false);
  const sentinelaUsuariosRef = useRef(null);

  async function carregarPaginaUsuarios(primeiraPagina = false) {
    const uid = auth.currentUser?.uid;
    if (!uid || carregandoUsuariosRef.current || (!primeiraPagina && !temMaisUsuarios)) return;
    carregandoUsuariosRef.current = true;
    setCarregandoMaisUsuarios(true);
    try {
      const cursor = primeiraPagina ? null : metadataUsuariosRef.current.lastDocumentId;
      const snapshot = await getDocs(query(
        collection(db, "users"),
        orderBy(documentId()),
        ...(cursor ? [startAfter(cursor)] : []),
        limit(20)
      ));
      const porId = new Map(usuariosRef.current.map((usuario) => [usuario.id, usuario]));
      snapshot.docs.forEach((item) => porId.set(item.id, mapearUsuarioParaCache(item)));
      const lista = [...porId.values()];
      usuariosRef.current = lista;
      setUsuarios(lista);
      metadataUsuariosRef.current = {
        ...metadataUsuariosRef.current,
        lastDocumentId: snapshot.docs[snapshot.docs.length - 1]?.id || cursor || null,
        hasMore: snapshot.size === 20,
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
  }

  useEffect(() => {
    const unsub = onSnapshot(
      collection(db, "calendarios"),
      (snap) => {
        const lista = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        lista.sort((a, b) => new Date(b.inicio).getTime() - new Date(a.inicio).getTime());
        setCalendarios(lista);
      },
      (e) => console.error("Erro ao carregar calendários:", e)
    );
    return unsub;
  }, []);

  useEffect(() => onSnapshot(collection(db, "sincronismos"), (snap) => {
    setSincronismos(snap.docs.map((item) => ({ id: item.id, ...item.data() })).sort((a, b) => String(a.nome).localeCompare(String(b.nome), "pt-BR")));
  }, (e) => console.error("Erro ao carregar sincronismos:", e)), []);

  useEffect(() => {
    if (tela !== "regional" || !adminNucleo) return;
    (async () => {
      try {
        const res = await getDocs(
          query(collection(db, "users"), where("cargos", "array-contains", "regional"))
        );
        setRegionais(
          res.docs.map((d) => {
            const x = d.data();
            return {
              id: d.id,
              nome: x.nome || "Sem nome",
              email: x.email || "",
              unidadesComando: x.unidadesComando || [],
            };
          })
        );
      } catch (e) {
        console.error("Erro ao carregar regionais:", e);
      }
    })();
  }, [tela, adminNucleo]);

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
        const atualizados = await Promise.all(changes.docs.map(async (change) => {
          const item = change.data();
          const usuario = await getDoc(doc(db, "users", item.entityId));
          return {
            id: item.entityId,
            usuario: usuario.exists() ? mapearUsuarioParaCache(usuario) : null,
          };
        }));
        if (!ativo) return;
        const porId = new Map(usuariosRef.current.map((usuario) => [usuario.id, usuario]));
        atualizados.forEach(({ id, usuario }) => usuario ? porId.set(id, usuario) : porId.delete(id));
        usuariosRef.current = [...porId.values()];
        setUsuarios(usuariosRef.current);
        revision = Number(changes.docs[changes.docs.length - 1].data().revision);
        metadataUsuariosRef.current = {
          ...metadataUsuariosRef.current,
          revision,
          ...(databaseUpdatedAt ? { databaseUpdatedAt } : {}),
        };
        await saveCachedData(uid, "users:directory", usuariosRef.current, metadataUsuariosRef.current);
      }
      if (ativo && revision < revisionAlvo) {
        metadataUsuariosRef.current = {
          ...metadataUsuariosRef.current,
          revision: revisionAlvo,
          ...(databaseUpdatedAt ? { databaseUpdatedAt } : {}),
        };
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
          const novos = cached.data.map((usuario) => ({
            ...usuario,
            criadoEmMs: usuario.criadoEmMs ?? (usuario.criadoEm?.toDate?.().getTime() || 0),
          }));
          usuariosRef.current = novos;
          setUsuarios(novos);
          setTemMaisUsuarios(cached.metadata?.hasMore !== false);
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
          metadataUsuariosRef.current = {
            revision: revisionAtual,
            databaseUpdatedAt: index?.data()?.updatedAt || null,
          };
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
  }, [tela]);

  useEffect(() => {
    if (tela !== "r-usuario" || !sentinelaUsuariosRef.current || typeof IntersectionObserver === "undefined") return undefined;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && !busca.trim()) carregarPaginaUsuarios();
    }, { rootMargin: "200px" });
    observer.observe(sentinelaUsuariosRef.current);
    return () => observer.disconnect();
  }, [tela, busca, usuarios.length, temMaisUsuarios, carregandoMaisUsuarios]);

  const calSel = calendarios.find((c) => c.id === calSelId) || null;
  const unidadesExc = adminNucleo ? ["Todas", ...unidadesPermitidas] : unidadesPermitidas;
  const unidadeAtual = unidExc || unidadesExc[0] || "";

  const listaSeriesBase = segmentos.length > 0 ? segmentos : SERIES_FALLBACK.map((nome) => ({ nome, unidades: [] }));
  const listaSeriesParaUnidade = (unidade) => listaSeriesBase
    .filter((item) => !unidade || unidade === "Todas" || !item.unidades?.length || item.unidades.includes(unidade))
    .map((item) => item.nome);
  const listaSeriesTurma = listaSeriesParaUnidade(novaTurma.unidade);
  const listaSeriesExcecao = listaSeriesParaUnidade(unidadeAtual);

  /* ---------- ações ---------- */

  const limpar = () => {
    setErro("");
    setBusca("");
    setCalSelId(null);
    setRegSel(null);
    setCsvData([]);
    setCsvErros([]);
    setCsvIgnoradas([]);
    setNovoSegmento("");
  };

  const ir = (id) => {
    limpar();
    setSucesso("");
    if (id === "turma") {
      setNovaTurma({ unidade: unidadesPermitidas[0] || "", serie: "", turno: "M", turma: "" });
    }
    if (id === "unidade") setNovaUnidadeNome("");
    if (id === "segmento") {
      setModoUnidadesSegmento("todas");
      setUnidadeUnicaSegmento(todasUnidades[0] || "");
      setUnidadesSelecionadasSegmento([...todasUnidades]);
    }
    if (id === "calendario") setNovoCal({ nome: "", inicio: "", fim: "" });
    if (id === "excecao") {
      setUnidExc("");
      setExcecao({ dataInicio: "", dataFim: "", motivo: "", tipo: "todas", serie: "", turma: "" });
    }
    setTela(id);
  };

  const voltar = () => {
    limpar();
    setTela(null);
  };

  const concluir = (msg) => {
    limpar();
    setTela(null);
    setSucesso(msg);
    setTimeout(() => setSucesso(""), 3500);
  };

  const adicionarSegmento = async () => {
    setErro("");
    if (!adminNucleo) {
      setErro("Apenas Admin e Núcleo podem cadastrar segmentos.");
      return;
    }
    const nome = normalizarNome(novoSegmento);
    if (!nome) {
      setErro("Informe o nome do segmento.");
      return;
    }
    let unidadesDoSegmento = [];
    if (modoUnidadesSegmento === "uma") {
      if (!unidadeUnicaSegmento) { setErro("Selecione a unidade do segmento."); return; }
      unidadesDoSegmento = [unidadeUnicaSegmento];
    } else if (modoUnidadesSegmento === "personalizadas") {
      if (!unidadesSelecionadasSegmento.length) { setErro("Mantenha ao menos uma unidade selecionada."); return; }
      unidadesDoSegmento = unidadesSelecionadasSegmento;
    }
    setSalvando(true);
    try {
      await criarSegmento(nome, unidadesDoSegmento);
      concluir("Segmento cadastrado com sucesso.");
    } catch (e) {
      console.error(e);
      setErro(e.message || "Erro ao cadastrar segmento.");
    } finally {
      setSalvando(false);
    }
  };

  const handleExcluirSegmento = async (id, nome) => {
    setErro("");
    if (!adminNucleo) {
      setErro("Apenas Admin e Núcleo podem excluir segmentos.");
      return;
    }
    if (!(await confirmarAcao({ title: "Excluir segmento?", message: `Excluir o segmento "${nome}"?`, danger: true, confirmLabel: "Excluir" }))) return;
    try {
      await excluirSegmento(id);
    } catch (e) {
      console.error(e);
      setErro("Erro ao excluir segmento.");
    }
  };

  const adicionarTurma = async () => {
    setErro("");
    if (!podeTurma) {
      setErro("Você não tem permissão para cadastrar turmas.");
      return;
    }
    const nome = novaTurma.turma.trim();
    if (!novaTurma.unidade || !novaTurma.serie || !novaTurma.turno || !nome) {
      setErro("Preencha todos os campos.");
      return;
    }
    if (!pertenceAoEscopo(novaTurma.unidade, unidadesPermitidas)) {
      setErro("Você não tem permissão para cadastrar turmas nessa unidade.");
      return;
    }
    const duplicada = turmas.some(
      (t) =>
        t.unidade === novaTurma.unidade &&
        t.turma?.trim().toLocaleLowerCase("pt-BR") === nome.toLocaleLowerCase("pt-BR")
    );
    if (duplicada) {
      setErro("Já existe uma turma com esse nome nessa unidade.");
      return;
    }
    setSalvando(true);
    try {
      await addDoc(collection(db, "turmas_escolares"), {
        unidade: novaTurma.unidade,
        serie: novaTurma.serie,
        turno: novaTurma.turno,
        turma: nome,
        ativo: true,
        criadoEm: serverTimestamp(),
      });
      concluir("Turma cadastrada com sucesso.");
    } catch (e) {
      console.error(e);
      setErro("Erro ao cadastrar turma.");
    } finally {
      setSalvando(false);
    }
  };

  const adicionarUnidade = async () => {
    setErro("");
    if (!adminNucleo) {
      setErro("Você não tem permissão para cadastrar unidades.");
      return;
    }
    const nome = normalizarNome(novaUnidadeNome);
    if (!nome) {
      setErro("Informe o nome da unidade.");
      return;
    }
    if (todasUnidades.some((u) => u.toLocaleLowerCase("pt-BR") === nome.toLocaleLowerCase("pt-BR"))) {
      setErro("Essa unidade já está cadastrada.");
      return;
    }
    setSalvando(true);
    try {
      const r = await criarUnidade(nome);
      if (!r) {
        setErro("Não foi possível cadastrar a unidade.");
        return;
      }
      concluir("Unidade cadastrada com sucesso.");
    } catch (e) {
      console.error(e);
      setErro("Erro ao cadastrar unidade.");
    } finally {
      setSalvando(false);
    }
  };

  const handleFileUpload = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024 || !permitirAcaoLocal("import-class-groups", 3000)) { setCsvData([]); setCsvErros(["Aguarde antes de importar novamente e use um arquivo de até 10 MB."]); event.target.value = ""; return; }
    if (!/\.(xlsx|xls)$/i.test(file.name)) {
      setCsvData([]); setCsvIgnoradas([]); setCsvErros(["Envie uma planilha Excel .xlsx ou .xls."]); event.target.value = ""; return;
    }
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
      const dados = [];
      const erros = [];
      const ignoradas = [];
      linhas.slice(inicio).forEach((linha, offset) => {
        if (!linha.some((cell) => String(cell || "").trim())) return;
        const [unidadeRaw, serieRaw, turnoRaw] = linha;
        const unidade = String(unidadeRaw || "").trim();
        const serie = String(serieRaw || "").trim();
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
    if (!adminNucleo) {
      setErro("Você não tem permissão para importar turmas.");
      return;
    }
    if (!csvData.length || csvErros.length) return;
    setSalvando(true);
    try {
      const batch = writeBatch(db);
      const existentes = new Set(todasUnidades.map((u) => u.toLocaleLowerCase("pt-BR")));
      const novas = new Set();
      csvData.forEach((item) => {
        const k = item.unidade.toLocaleLowerCase("pt-BR");
        if (!existentes.has(k)) {
          novas.add(item.unidade);
          existentes.add(k);
        }
      });
      novas.forEach((nome) => {
        batch.set(doc(collection(db, "unidades_db")), { nome, criadoEm: serverTimestamp() });
      });
      csvData.forEach((item) => {
        batch.set(doc(collection(db, "turmas_escolares")), {
          ...item,
          ativo: true,
          criadoEm: serverTimestamp(),
          atualizadoEm: serverTimestamp(),
        });
      });
      await batch.commit();
      concluir("Importação concluída.");
    } catch (e) {
      console.error(e);
      setErro("Erro ao importar os dados.");
    } finally {
      setSalvando(false);
    }
  };

  const criarCalendario = async () => {
    setErro("");
    if (!adminNucleo) {
      setErro("Você não tem permissão para criar calendários.");
      return;
    }
    if (!novoCal.nome.trim() || !novoCal.inicio || !novoCal.fim) {
      setErro("Preencha todos os campos.");
      return;
    }
    if (novoCal.fim < novoCal.inicio) {
      setErro("A data final deve ser posterior à inicial.");
      return;
    }
    setSalvando(true);
    try {
      await addDoc(collection(db, "calendarios"), {
        nome: novoCal.nome.trim(),
        inicio: novoCal.inicio,
        fim: novoCal.fim,
        excecoes: [],
        criadoEm: serverTimestamp(),
      });
      concluir("Calendário criado com sucesso.");
    } catch (e) {
      console.error(e);
      setErro("Erro ao criar calendário.");
    } finally {
      setSalvando(false);
    }
  };

  const adicionarExcecao = async () => {
    setErro("");
    if (!calSel) return;
    if (!gerente) {
      setErro("Você não tem permissão para adicionar exceções.");
      return;
    }
    if (!excecao.dataInicio) {
      setErro("Informe a data inicial.");
      return;
    }
    const fim = excecao.dataFim || excecao.dataInicio;
    if (fim < excecao.dataInicio) {
      setErro("A data final é inválida.");
      return;
    }
    if (excecao.tipo === "serie" && !excecao.serie) {
      setErro("Selecione uma série.");
      return;
    }
    if (excecao.tipo === "turma" && !excecao.turma) {
      setErro("Selecione uma turma.");
      return;
    }
    const unidadeExcecao = unidadeAtual === "Todas" ? null : unidadeAtual;
    if (unidadeExcecao && !pertenceAoEscopo(unidadeExcecao, unidadesPermitidas)) {
      setErro("Você não tem permissão para adicionar exceções nessa unidade.");
      return;
    }
    if (!adminNucleo && !unidadeExcecao) {
      setErro("Selecione uma unidade específica para adicionar a exceção.");
      return;
    }
    if (ehDirecao && !ehRegional && !adminNucleo && unidadeExcecao !== unidadePerfil) {
      setErro("Você só pode adicionar exceções na sua unidade.");
      return;
    }
    setSalvando(true);
    try {
      const nova = {
        id: crypto.randomUUID(),
        dataInicio: excecao.dataInicio,
        dataFim: fim,
        motivo: excecao.motivo.trim() || "Sem motivo",
        tipo: excecao.tipo,
        serie: excecao.tipo === "serie" ? excecao.serie : null,
        turma: excecao.tipo === "turma" ? excecao.turma : null,
        unidade: unidadeExcecao,
      };
      await updateDoc(doc(db, "calendarios", calSel.id), {
        excecoes: [...(calSel.excecoes || []), nova],
      });
      setExcecao({ dataInicio: "", dataFim: "", motivo: "", tipo: "todas", serie: "", turma: "" });
      concluir("Exceção adicionada.");
    } catch (e) {
      console.error(e);
      setErro("Erro ao adicionar exceção.");
    } finally {
      setSalvando(false);
    }
  };

  const removerExcecao = async (id) => {
    if (!calSel) return;
    const alvo = (calSel.excecoes || []).find((e) => e.id === id);
    if (!alvo) return;
    if (!podeTurma) {
      setErro("Você não tem permissão para remover exceções.");
      return;
    }
    if (!adminNucleo) {
      const u = unidadeDaExcecao(alvo);
      if (u === null || !pertenceAoEscopo(u, unidadesPermitidas)) {
        setErro("Você só pode remover exceções das suas unidades.");
        return;
      }
    }
    if (!(await confirmarAcao({ title: "Remover exceção?", message: "Remover esta exceção?", danger: true, confirmLabel: "Remover" }))) return;
    try {
      await updateDoc(doc(db, "calendarios", calSel.id), {
        excecoes: (calSel.excecoes || []).filter((e) => e.id !== id),
      });
    } catch (e) {
      console.error(e);
      setErro("Erro ao remover exceção.");
    }
  };

  const excluirTurma = async (turma) => {
    setErro("");
    if (!podeTurma) {
      setErro("Você não tem permissão para excluir turmas.");
      return;
    }
    if (!pertenceAoEscopo(turma.unidade, unidadesPermitidas)) {
      setErro("Você não tem permissão para excluir turmas dessa unidade.");
      return;
    }
    if (!(await confirmarAcao({ title: "Excluir turma?", message: `Excluir a turma "${turma.turma}"?`, danger: true, confirmLabel: "Excluir" }))) return;
    try {
      await deleteDoc(doc(db, "turmas_escolares", turma.id));
    } catch (e) {
      console.error(e);
      setErro("Não foi possível excluir a turma.");
    }
  };

  const excluirUnidadeCompleta = async (nome) => {
    setErro("");
    if (!adminNucleo) {
      setErro("Você não tem permissão para excluir unidades.");
      return;
    }
    const daUnidade = turmas.filter((t) => t.unidade === nome);
    const msg =
      `Deseja excluir a unidade "${nome}"?` +
      (daUnidade.length ? `\n\n${daUnidade.length} turma(s) também serão excluídas.` : "");
    if (!(await confirmarAcao({ title: "Confirmar exclusão?", message: msg, danger: true, confirmLabel: "Excluir" }))) return;
    setSalvando(true);
    try {
      const batch = writeBatch(db);
      daUnidade.forEach((t) => batch.delete(doc(db, "turmas_escolares", t.id)));
      await batch.commit();
      await excluirUnidade(nome);
    } catch (e) {
      console.error(e);
      setErro("Erro ao excluir unidade.");
    } finally {
      setSalvando(false);
    }
  };

  const excluirCalendario = async (cal) => {
    setErro("");
    if (!adminNucleo) {
      setErro("Você não tem permissão para excluir calendários.");
      return;
    }
    if (!(await confirmarAcao({ title: "Excluir calendário?", message: `Excluir o calendário "${cal.nome}"?`, danger: true, confirmLabel: "Excluir" }))) return;
    try {
      await deleteDoc(doc(db, "calendarios", cal.id));
    } catch (e) {
      console.error(e);
      setErro("Erro ao excluir calendário.");
    }
  };

  const excluirSincronismo = async (sincronismo) => {
    if (!(await confirmarAcao({ title: "Remover sincronismo?", message: `Remover o sincronismo "${sincronismo.nome}" e todas as guias?`, danger: true, confirmLabel: "Remover" }))) return;
    try {
      await removerSincronismo(sincronismo.id);
    } catch (e) {
      console.error(e);
      setErro("Não foi possível remover o sincronismo.");
    }
  };

  const excluirMateria = async (materia) => {
    if (!(await confirmarAcao({ title: "Remover matéria?", message: `Remover "${materia.nome}" e os sincronismos vinculados?`, danger: true, confirmLabel: "Remover" }))) return;
    setSalvando(true);
    setErro("");
    try {
      await removerMateria(materia);
    } catch (e) {
      console.error(e);
      setErro("Não foi possível remover a matéria.");
    } finally {
      setSalvando(false);
    }
  };

  const salvarRegional = async () => {
    if (!regSel || !adminNucleo) return;
    setSalvando(true);
    try {
      await updateDoc(doc(db, "users", regSel.id), { unidadesComando: unidadesTemp });
      concluir("Unidades do regional salvas.");
    } catch (e) {
      console.error(e);
      setErro("Erro ao salvar as unidades do regional.");
    } finally {
      setSalvando(false);
    }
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
    setErro("");
    if (!usuarioNoEscopo(u)) {
      setErro("Você não tem permissão para excluir este usuário.");
      return;
    }
    if (!(await confirmarAcao({ title: "Excluir usuário?", message: `Excluir o usuário "${u.nome || u.email}"? Esta ação é permanente.`, danger: true, confirmLabel: "Excluir" }))) return;
    try {
      await deleteDoc(doc(db, "users", u.id));
      usuariosRef.current = usuariosRef.current.filter((x) => x.id !== u.id);
      setUsuarios(usuariosRef.current);
    } catch (e) {
      console.error(e);
      setErro("Não foi possível excluir o usuário.");
    }
  };

  /* ---------- menu ---------- */

  const ADD = [
    { id: "materia", icon: Layers, label: "Cadastrar matéria", desc: "Adicionar disciplina", ok: adminNucleo },
    { id: "ver-sincronismo", icon: Eye, label: "Conferir sincronismo", desc: "Abrir calendário importado", ok: adminNucleo },
    { id: "sincronismo", icon: FileSpreadsheet, label: "Novo sincronismo", desc: "Importar planilha por segmento", ok: adminNucleo },
    { id: "usuario", icon: UserPlus, label: "Adicionar usuário", desc: "Novo acesso", ok: gerente },
    { id: "turma", icon: GraduationCap, label: "Nova turma", desc: "Cadastrar turma", ok: podeTurma },
    { id: "excecao", icon: CalendarX, label: "Nova exceção", desc: "Feriados/Recessos", ok: gerente },
    { id: "unidade", icon: Building2, label: "Nova unidade", desc: "Cadastrar unidade", ok: adminNucleo },
    { id: "segmento", icon: Layers, label: "Novo segmento", desc: "Adicionar série", ok: adminNucleo },
    { id: "turmas-excel", icon: FileSpreadsheet, label: "Importar turmas por Excel", desc: "Várias turmas", ok: adminNucleo },
    { id: "calendario", icon: CalendarPlus, label: "Novo calendário", desc: "Calendário acadêmico", ok: adminNucleo },
    { id: "regional", icon: UserCheck, label: "Atribuir unidades", desc: "Vincular regional", ok: adminNucleo },
  ].filter((a) => a.ok);

  const REM = [
    { id: "r-materia", icon: Layers, label: "Remover/Editar matéria", desc: "Gerenciar disciplinas", ok: adminNucleo },
    { id: "r-sincronismo", icon: FileSpreadsheet, label: "Remover/Editar sincronismo", desc: "Gerenciar planilhas", ok: adminNucleo },
    { id: "r-excecao", icon: CalendarX, label: "Remover/Editar exceção", desc: "Gerenciar exceções", ok: podeTurma },
    { id: "r-turma", icon: GraduationCap, label: "Remover/Editar turma", desc: "Gerenciar turmas", ok: podeTurma },
    { id: "r-usuario", icon: UserMinus, label: "Remover/Editar usuário", desc: "Gerenciar usuários", ok: podeTurma },
    { id: "r-segmento", icon: Layers, label: "Remover/Editar segmento", desc: "Gerenciar séries", ok: adminNucleo },
    { id: "r-unidade", icon: Building2, label: "Remover/Editar unidade", desc: "Gerenciar unidades", ok: adminNucleo },
    { id: "r-calendario", icon: CalendarX, label: "Remover/Editar calendário", desc: "Gerenciar calendários", ok: adminNucleo },
  ].filter((a) => a.ok);

  const TITULOS = {
    materia: "Matérias",
    "ver-sincronismo": "Conferir sincronismo",
    turma: "Nova turma", unidade: "Nova unidade", "turmas-excel": "Importar turmas por Excel",
    calendario: "Novo calendário", excecao: "Nova exceção", regional: "Atribuir unidades",
    segmento: "Novo segmento",
    sincronismo: "Novo sincronismo", "r-sincronismo": "Remover sincronismo",
    "r-turma": "Remover/Editar turma", "r-unidade": "Remover/Editar unidade",
    "r-calendario": "Remover/Editar calendário", "r-excecao": "Remover/Editar exceção",
    "r-usuario": "Remover usuário", "r-segmento": "Remover segmento", "r-materia": "Remover/Editar matéria",
  };

  if (perfilCarregando) {
    return (
      <div className={`bottom-sheet-backdrop fixed inset-0 z-[999] flex items-end justify-center bg-gray-950/35 backdrop-blur-sm ${closing ? "is-closing" : ""}`} onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
        <div className={`bottom-sheet-panel w-full rounded-t-[28px] bg-white px-8 py-6 text-sm font-semibold shadow-[0_-12px_40px_rgba(0,0,0,0.12)] sm:w-auto ${closing ? "is-closing" : ""}`} onClick={(e) => e.stopPropagation()}>
          Carregando...
        </div>
      </div>
    );
  }

  if (tela === "sincronismo") return <SyncModal onClose={() => setTela(null)} />;
  if (tela === "materia") return <MateriasModal onClose={() => setTela(null)} />;

  if (tela === "usuario") {
    return (
      <CadastrarUsuario
        onClose={close}
        onSuccess={() => onUsuarioCadastrado?.()}
        perfilAtivo={perfilAtivo}
        unidadesEscopo={unidadesEscopo}
      />
    );
  }

  const normalizarBusca = (texto) => String(texto || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase("pt-BR");
  const termo = normalizarBusca(busca);
  const filtra = (...partes) => !termo || normalizarBusca(partes.filter(Boolean).join(" ")).includes(termo);

  const excecoesVisiveis = (cal) =>
    (cal?.excecoes || []).filter((e) => {
      if (adminNucleo) return true;
      const u = unidadeDaExcecao(e);
      return u !== null && pertenceAoEscopo(u, unidadesPermitidas);
    });

  const listaCalendarios = (
    <div className="flex flex-col gap-2">
      {calendarios.filter((c) => filtra(c.nome, c.inicio, c.fim)).length === 0 ? (
        <Vazio>Nenhum calendário cadastrado.</Vazio>
      ) : (
        calendarios.filter((c) => filtra(c.nome, c.inicio, c.fim)).map((c) => (
          <ItemLista
            key={c.id}
            titulo={c.nome}
            subtitulo={`${fmt(c.inicio)} até ${fmt(c.fim)}`}
            onClick={() => setCalSelId(c.id)}
          />
        ))
      )}
    </div>
  );

  const turmasDaUnidadeExc = turmasPermitidas
    .filter((t) => t.unidade === unidadeAtual && t.ativo !== false)
    .sort((a, b) => String(a.turma).localeCompare(String(b.turma), "pt-BR"));

  const turmasRemover = turmasPermitidas
    .filter((t) => filtra(t.turma, t.unidade, t.serie))
    .sort(
      (a, b) =>
        String(a.unidade).localeCompare(String(b.unidade), "pt-BR") ||
        String(a.turma).localeCompare(String(b.turma), "pt-BR")
    );

  const usuariosRemover = usuarios
    .filter(usuarioNoEscopo)
    .filter((u) => filtra(u.nome, u.email))
    .sort((a, b) => String(a.nome || "").localeCompare(String(b.nome || ""), "pt-BR"));

  const unidadesRemover = unidadesPermitidas.filter((u) => filtra(u));

  const acaoVoltar = () => {
    if (calSel && (tela === "excecao" || tela === "r-excecao")) return setCalSelId(null);
    if (regSel) return setRegSel(null);
    return voltar();
  };

  const abrirEditor = (titulo, campos, salvar) => {
    setValoresEditor(Object.fromEntries(campos.map((campo) => [campo.id, campo.value ?? ""])));
    setEditor({ titulo, campos, salvar });
  };

  const salvarEditor = async () => {
    if (!editor || salvando) return;
    setSalvando(true);
    try {
      await editor.salvar(valoresEditor);
      setEditor(null);
      setSucesso("Alterações salvas.");
      setTimeout(() => setSucesso(""), 3500);
    } catch (error) {
      console.error("Erro ao editar registro:", error);
      setErro(error.message || "Não foi possível salvar as alterações.");
    } finally {
      setSalvando(false);
    }
  };

  const mostrarRemover = modo === "remover" && REM.length > 0;
  const servicosMenu = (mostrarRemover ? REM : ADD).filter((item) => filtra(item.label, item.desc));

  const ServicoBotao = ({ icon: Icon, label, onClick, perigo }) => (
    <button
      type="button"
      onClick={onClick}
      className="flex flex-col items-center justify-center gap-2 rounded-2xl bg-white p-3 shadow-sm border border-gray-100 hover:shadow-md transition-all active:scale-95"
    >
      <Icon size={22} strokeWidth={1.7} className="text-black" />
      <span className="text-center text-[11px] font-semibold text-gray-700 leading-tight">{label}</span>
    </button>
  );

  return (
    <div className={`bottom-sheet-backdrop fixed inset-0 z-[999] flex items-end justify-center bg-gray-950/35 backdrop-blur-sm ${closing ? "is-closing" : ""}`} onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
      <div
        className={`bottom-sheet-panel max-h-[94dvh] w-full ${tela === "segmento" ? "max-w-lg" : "max-w-3xl"} overflow-y-auto rounded-t-[28px] border border-gray-100 bg-white p-5 pb-[max(24px,env(safe-area-inset-bottom))] shadow-[0_-12px_40px_rgba(0,0,0,0.12)] sm:p-8 ${closing ? "is-closing" : ""}`}
        style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
        onClick={(e) => e.stopPropagation()}
      >
        <style>{`::-webkit-scrollbar { display: none; }`}</style>
        
        <div className="mb-4 flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            {tela ? (
              <button
                type="button"
                onClick={acaoVoltar}
                aria-label="Voltar"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#f2f2f2] hover:bg-gray-200 transition-colors"
              >
                <ChevronLeft size={18} />
              </button>
            ) : (
              <Settings size={24} className="text-gray-900" />
            )}
            <h2 className="truncate text-xl font-extrabold text-gray-900">
              {tela ? TITULOS[tela] : "Mais"}
            </h2>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label="Fechar"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#f2f2f2] hover:bg-gray-200 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {sucesso && (
          <div className="mb-4 flex items-center gap-2 rounded-2xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700">
            <CheckCircle2 size={16} /> {sucesso}
          </div>
        )}

        {erro && (
          <div className="mb-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">
            {erro}
          </div>
        )}

        {editor && <div className={`bottom-sheet-backdrop fixed inset-0 z-[1001] flex items-end justify-center bg-gray-950/35 backdrop-blur-sm ${editorClosing ? "is-closing" : ""}`} onClick={(event) => { if (event.target === event.currentTarget) closeEditor(); }}>
          <form className={`bottom-sheet-panel w-full max-w-xl space-y-4 rounded-t-[28px] border border-gray-100 bg-white p-5 pb-[max(24px,env(safe-area-inset-bottom))] shadow-[0_-12px_40px_rgba(0,0,0,0.12)] ${editorClosing ? "is-closing" : ""}`} onClick={(event) => event.stopPropagation()} onSubmit={(event) => { event.preventDefault(); salvarEditor(); }}>
            <h3 className="text-lg font-extrabold">Editar {editor.titulo}</h3>
            {editor.campos.map((campo) => <label key={campo.id} className="block text-sm font-semibold text-gray-700">{campo.label}
              {campo.tipo === "select" ? <select className={`${field} mt-1`} value={valoresEditor[campo.id] || ""} onChange={(event) => setValoresEditor((atual) => ({ ...atual, [campo.id]: event.target.value }))}>{campo.opcoes.map(([valor, nome]) => <option key={valor} value={valor}>{nome}</option>)}</select>
                : <input required className={`${field} mt-1`} type={campo.tipo || "text"} value={valoresEditor[campo.id] || ""} onChange={(event) => setValoresEditor((atual) => ({ ...atual, [campo.id]: event.target.value }))} />}
            </label>)}
            <div className="flex gap-2"><button type="button" onClick={closeEditor} className="flex-1 rounded-xl bg-gray-100 py-3 font-semibold">Cancelar</button><button type="submit" disabled={salvando} className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-pensi-yellow py-3 font-semibold text-gray-950 disabled:opacity-50"><Save size={16} />{salvando ? "Salvando..." : "Salvar"}</button></div>
          </form>
        </div>}

        {/* ============ MENU INICIAL ============ */}
        {!tela && (
          <div className="flex flex-col gap-6">
            <div><h3 className="text-xl font-semibold tracking-tight text-gray-950">O que você gostaria de fazer?</h3><p className="mt-1 text-sm text-gray-500">Escolha uma área para adicionar, consultar ou atualizar informações.</p></div>
            <label className="flex items-center gap-3 rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-gray-500">
              <Search size={18} />
              <input type="search" value={busca} onChange={(event) => setBusca(event.target.value)} placeholder="Do que você precisa?" className="min-w-0 flex-1 bg-transparent text-sm text-gray-900 outline-none" />
            </label>

            {REM.length > 0 && (
              <div className="grid gap-3 sm:grid-cols-2" style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}>
                <style>{`::-webkit-scrollbar { display: none; }`}</style>
                <button
                  type="button"
                  onClick={() => setModo("adicionar")}
                  className={`group flex min-h-24 items-center gap-4 rounded-2xl border p-4 text-left transition ${
                    modo === "adicionar" 
                      ? "border-amber-300 bg-amber-50 text-gray-950"
                      : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
                  }`}
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-pensi-yellow text-gray-950"><PlusCircle size={19}/></span>
                  <span className="min-w-0 flex-1"><span className="block text-base font-semibold">Adicionar</span><span className="mt-1 block text-sm text-gray-500">Criar novos registros</span></span><ChevronRight size={17} className="text-gray-400 transition group-hover:translate-x-0.5"/>
                </button>

                <button
                  type="button"
                  onClick={() => setModo("remover")}
                  className={`group flex min-h-24 items-center gap-4 rounded-2xl border p-4 text-left transition ${
                    modo === "remover" 
                      ? "border-amber-300 bg-amber-50 text-gray-950"
                      : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
                  }`}
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gray-100 text-gray-800"><Trash2 size={18}/></span>
                  <span className="min-w-0 flex-1"><span className="block text-base font-semibold">Remover ou editar</span><span className="mt-1 block text-sm text-gray-500">Consultar e gerenciar registros</span></span><ChevronRight size={17} className="text-gray-400 transition group-hover:translate-x-0.5"/>
                </button>
              </div>
            )}

            <div>
              <h3 className="mb-3 text-sm font-semibold text-gray-900">Áreas disponíveis</h3>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {servicosMenu.map((a) => (
                  <ServicoBotao
                    key={a.id}
                    icon={mostrarRemover ? Trash2 : a.icon}
                    label={a.label}
                    perigo={mostrarRemover}
                    onClick={() => ir(a.id)}
                  />
                ))}
                {servicosMenu.length === 0 && <p className="col-span-4 py-6 text-center text-xs text-gray-500">Nenhum resultado encontrado.</p>}
              </div>
            </div>
          </div>
        )}

        {/* ============ NOVO SEGMENTO ============ */}
        {tela === "segmento" && (
          <div className="space-y-4">
            <div className="space-y-4 rounded-2xl bg-gray-50 p-5">
              <div className="mb-4 flex items-start gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-gray-700"><Layers size={20} /></span>
                <div><h3 className="text-sm font-black uppercase">Novo segmento</h3><p className="mt-1 text-xs leading-relaxed text-gray-500">Cadastre uma série ou segmento para usar nas turmas, exceções e guias de sincronismo.</p></div>
              </div>
              <form onSubmit={(event) => { event.preventDefault(); adicionarSegmento(); }} className="space-y-3">
                <div>
                  <Label>Nome do segmento / série</Label>
                  <input autoFocus value={novoSegmento} onChange={(event) => setNovoSegmento(event.target.value)} placeholder="Ex.: 1ª série Ensino Médio" className={field} />
                </div>
                <div className="rounded-2xl border border-gray-100 bg-white p-4">
                  <p className="mb-2 text-[11px] font-black uppercase tracking-wide">Disponibilidade por unidade</p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {[["todas", "Todas"], ["uma", "Uma unidade"], ["personalizadas", "Escolher unidades"]].map(([valor, rotulo]) => (
                      <button key={valor} type="button" onClick={() => { setModoUnidadesSegmento(valor); if (valor === "personalizadas" && !unidadesSelecionadasSegmento.length) setUnidadesSelecionadasSegmento([...todasUnidades]); }} className={`rounded-xl border px-3 py-2 text-[10px] font-semibold transition-colors ${modoUnidadesSegmento === valor ? "border-gray-300 bg-gray-100 text-gray-900" : "border-gray-200 bg-white text-gray-500 hover:bg-gray-50"}`}>{rotulo}</button>
                    ))}
                  </div>
                  {modoUnidadesSegmento === "todas" && <p className="mt-2 text-[11px] text-gray-500">O segmento ficará disponível em todas as unidades.</p>}
                  {modoUnidadesSegmento === "uma" && <select value={unidadeUnicaSegmento} onChange={(event) => setUnidadeUnicaSegmento(event.target.value)} className={`${field} mt-3`}><option value="">Selecione uma unidade</option>{todasUnidades.map((unidade) => <option key={unidade} value={unidade}>{unidade}</option>)}</select>}
                  {modoUnidadesSegmento === "personalizadas" && <div className="mt-3 grid max-h-36 grid-cols-1 gap-1 overflow-y-auto sm:grid-cols-2">{todasUnidades.map((unidade) => { const marcado = unidadesSelecionadasSegmento.includes(unidade); return <label key={unidade} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold ${marcado ? "border-black bg-yellow-50" : "border-gray-200 bg-gray-50 text-gray-400"}`}><input type="checkbox" checked={marcado} onChange={() => setUnidadesSelecionadasSegmento((atual) => marcado ? atual.filter((item) => item !== unidade) : [...atual, unidade])} className="accent-black" />{unidade}</label>; })}</div>}
                </div>
                <p className="text-[11px] text-gray-500">Use o mesmo nome que aparece nas turmas para facilitar a associação automática.</p>
                <button type="submit" disabled={salvando || !novoSegmento.trim()} className={`${btnPrimary} flex items-center justify-center gap-2`}><Layers size={16} />{salvando ? "Salvando..." : "Cadastrar segmento"}</button>
              </form>
            </div>
          </div>
        )}
        {tela === "ver-sincronismo" && (
          <div className="flex max-h-[55vh] flex-col gap-2 overflow-y-auto">
            {sincronismos.length === 0 ? <Vazio>Nenhum sincronismo cadastrado.</Vazio> : sincronismos.map((item) => (
              <button key={item.id} type="button" onClick={() => { onNavigate?.({ key: item.materia, ano: item.ano }); close(); }} className="flex w-full items-center gap-3 rounded-2xl bg-[#f2f2f2] px-4 py-3 text-left transition-colors hover:bg-yellow-50">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white"><Eye size={18} /></span>
                <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{item.nome}</span><span className="block truncate text-sm text-gray-500">{item.materiaNome || item.materia} · {item.ano}</span></span>
                <ChevronRight size={18} className="shrink-0 text-gray-400" />
              </button>
            ))}
          </div>
        )}

        {/* ============ NOVA TURMA ============ */}
        {tela === "turma" && (
          <div>
            <Label>Unidade</Label>
            <select
              value={novaTurma.unidade}
              onChange={(e) => setNovaTurma((a) => ({ ...a, unidade: e.target.value }))}
              className={field}
            >
              <option value="">Selecione uma unidade</option>
              {unidadesPermitidas.map((u) => <option key={u} value={u}>{u}</option>)}
            </select>

            <Label>Série / Segmento</Label>
            <select
              value={novaTurma.serie}
              onChange={(e) => setNovaTurma((a) => ({ ...a, serie: e.target.value }))}
              className={field}
            >
              <option value="">Selecione uma série</option>
              {listaSeriesTurma.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>

            <Label>Turno</Label>
            <div className="flex gap-2">
              {TURNOS.map((t) => (
                <Chip key={t} ativo={novaTurma.turno === t} onClick={() => setNovaTurma((a) => ({ ...a, turno: t }))}>
                  {t === "M" ? "Manhã" : "Tarde"}
                </Chip>
              ))}
            </div>

            <Label>Nome da turma</Label>
            <input
              value={novaTurma.turma}
              onChange={(e) => setNovaTurma((a) => ({ ...a, turma: e.target.value }))}
              placeholder="Ex.: 6º ano A"
              className={field}
            />

            <button
              type="button"
              onClick={adicionarTurma}
              disabled={salvando || !unidadesPermitidas.length}
              className={`${btnPrimary} mt-5`}
            >
              {salvando ? "Salvando..." : "Cadastrar turma"}
            </button>
          </div>
        )}

        {/* ============ NOVA UNIDADE ============ */}
        {tela === "unidade" && (
          <div>
            <Label>Nome da unidade</Label>
            <input
              autoFocus
              value={novaUnidadeNome}
              onChange={(e) => setNovaUnidadeNome(e.target.value)}
              placeholder="Ex.: Icaraí 1"
              className={field}
            />
            <p className="mt-2 text-sm text-gray-400">
              A primeira letra será convertida automaticamente para maiúscula.
            </p>
            <button type="button" onClick={adicionarUnidade} disabled={salvando} className={`${btnPrimary} mt-5`}>
              {salvando ? "Salvando..." : "Cadastrar unidade"}
            </button>
          </div>
        )}

        {/* ============ IMPORTAR TURMAS POR EXCEL ============ */}
        {tela === "turmas-excel" && (
          <div>
            <div className="rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
              Selecione uma planilha Excel (.xlsx ou .xls) com estas colunas:
              <b className="mt-1 block">Unidade | Série | Turno | Nome da Turma | Nome da Turma...</b>
            </div>

            <input ref={fileInputRef} type="file" accept=".xlsx,.xls" onChange={handleFileUpload} className="hidden" />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-full bg-[#f2f2f2] py-4 font-semibold hover:bg-gray-200 transition-colors"
            >
              <Upload size={18} /> Selecionar arquivo Excel
            </button>

            {!!csvIgnoradas.length && <div className="mt-4 rounded-2xl bg-amber-50 px-4 py-3"><p className="mb-1 text-sm font-bold text-amber-900">Linhas ignoradas e avisos ({csvIgnoradas.length})</p>{csvIgnoradas.map((aviso, i) => <p key={i} className="text-xs text-amber-800">{aviso}</p>)}</div>}

            {csvErros.length > 0 && (
              <div className="mt-4 rounded-2xl bg-rose-50 px-4 py-3">
                <p className="mb-1 text-sm font-bold text-rose-700">{csvErros.length} erro(s) encontrado(s)</p>
                <div className="max-h-36 overflow-y-auto">
                  {csvErros.map((e, i) => <p key={i} className="text-sm text-rose-700">{e}</p>)}
                </div>
              </div>
            )}

            {csvData.length > 0 && csvErros.length === 0 && (
              <>
                <p className="mt-4 flex items-center gap-2 text-sm font-semibold text-emerald-700">
                  <CheckCircle2 size={16} /> {csvData.length} turma(s) prontas para importação.
                </p>
                <div className="mt-2 flex max-h-56 flex-col gap-2 overflow-y-auto">
                  {csvData.map((item, i) => (
                    <div key={i} className="rounded-2xl bg-[#f2f2f2] px-4 py-2">
                      <p className="font-semibold">{item.turma}</p>
                      <p className="text-sm text-gray-500">
                        {item.unidade} · {item.serie} · {item.turno === "M" ? "Manhã" : "Tarde"}
                      </p>
                    </div>
                  ))}
                </div>
                <button type="button" onClick={confirmarImportacao} disabled={salvando} className={`${btnPrimary} mt-4`}>
                  {salvando ? "Importando..." : "Confirmar importação"}
                </button>
              </>
            )}
          </div>
        )}

        {/* ============ NOVO CALENDÁRIO ============ */}
        {tela === "calendario" && (
          <div>
            <Label>Nome do calendário</Label>
            <input
              value={novoCal.nome}
              onChange={(e) => setNovoCal((a) => ({ ...a, nome: e.target.value }))}
              placeholder="Ex.: Ano letivo 2027"
              className={field}
            />
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Data inicial</Label>
                <input type="date" value={novoCal.inicio} onChange={(e) => setNovoCal((a) => ({ ...a, inicio: e.target.value }))} className={field} />
              </div>
              <div>
                <Label>Data final</Label>
                <input type="date" value={novoCal.fim} onChange={(e) => setNovoCal((a) => ({ ...a, fim: e.target.value }))} className={field} />
              </div>
            </div>
            <button type="button" onClick={criarCalendario} disabled={salvando} className={`${btnPrimary} mt-5`}>
              {salvando ? "Salvando..." : "Criar calendário"}
            </button>
          </div>
        )}

        {/* ============ NOVA EXCEÇÃO ============ */}
        {tela === "excecao" && !calSel && (
          <div>
            <p className="mb-3 text-sm text-gray-500">Escolha o calendário:</p>
            {listaCalendarios}
          </div>
        )}

        {tela === "excecao" && calSel && (
          <div>
            <p className="mb-1 text-sm text-gray-500">
              {calSel.nome} · {fmt(calSel.inicio)} até {fmt(calSel.fim)}
            </p>

            <Label>Unidade</Label>
            <div className="flex flex-wrap gap-2">
              {unidadesExc.length === 0 && <p className="text-sm text-gray-400">Nenhuma unidade disponível.</p>}
              {unidadesExc.map((u) => (
                <Chip key={u} ativo={unidadeAtual === u} onClick={() => setUnidExc(u)}>
                  {u === "Todas" ? "Todas as unidades" : u}
                </Chip>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Data inicial</Label>
                <input type="date" value={excecao.dataInicio} onChange={(e) => setExcecao((a) => ({ ...a, dataInicio: e.target.value }))} className={field} />
              </div>
              <div>
                <Label>Data final</Label>
                <input type="date" value={excecao.dataFim} min={excecao.dataInicio || undefined} onChange={(e) => setExcecao((a) => ({ ...a, dataFim: e.target.value }))} className={field} />
              </div>
            </div>

            <Label>Motivo</Label>
            <input
              value={excecao.motivo}
              onChange={(e) => setExcecao((a) => ({ ...a, motivo: e.target.value }))}
              placeholder="Ex.: Feriado municipal"
              className={field}
            />

            <Label>Aplicar em</Label>
            <div className="flex flex-wrap gap-2">
              {[["todas", "Toda a unidade"], ["serie", "Uma série"], ["turma", "Uma turma"]].map(([id, label]) => (
                <Chip
                  key={id}
                  ativo={excecao.tipo === id}
                  onClick={() => setExcecao((a) => ({ ...a, tipo: id, serie: "", turma: "" }))}
                >
                  {label}
                </Chip>
              ))}
            </div>

            {excecao.tipo === "serie" && (
              <>
                <Label>Série / Segmento</Label>
                <select value={excecao.serie} onChange={(e) => setExcecao((a) => ({ ...a, serie: e.target.value }))} className={field}>
                  <option value="">Selecione uma série</option>
                  {listaSeriesExcecao.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </>
            )}

            {excecao.tipo === "turma" && (
              <>
                <Label>Turma</Label>
                <select value={excecao.turma} onChange={(e) => setExcecao((a) => ({ ...a, turma: e.target.value }))} className={field}>
                  <option value="">Selecione uma turma</option>
                  {turmasDaUnidadeExc.map((t) => <option key={t.id} value={t.turma}>{t.turma}</option>)}
                </select>
                {turmasDaUnidadeExc.length === 0 && (
                  <p className="mt-2 text-sm text-rose-600">Nenhuma turma encontrada para esta unidade.</p>
                )}
              </>
            )}

            <button
              type="button"
              onClick={adicionarExcecao}
              disabled={salvando || !unidadeAtual || (excecao.tipo === "turma" && turmasDaUnidadeExc.length === 0)}
              className={`${btnPrimary} mt-5`}
            >
              {salvando ? "Salvando..." : "Adicionar exceção"}
            </button>
          </div>
        )}

        {/* ============ ATRIBUIR UNIDADES (REGIONAL) ============ */}
        {tela === "regional" && !regSel && (
          <div className="flex flex-col gap-2">
            {regionais.length === 0 ? (
              <Vazio>Nenhum regional cadastrado.</Vazio>
            ) : (
              regionais.map((r) => (
                <ItemLista
                  key={r.id}
                  titulo={r.nome}
                  subtitulo={`${r.email} · ${r.unidadesComando.length} unidade(s)`}
                  onClick={() => { setRegSel(r); setUnidadesTemp([...(r.unidadesComando || [])]); }}
                />
              ))
            )}
          </div>
        )}

        {tela === "regional" && regSel && (
          <div>
            <p className="mb-3 text-sm text-gray-500">
              Unidades que <b className="text-black">{regSel.nome}</b> poderá gerenciar:
            </p>
            <div className="flex max-h-72 flex-col gap-2 overflow-y-auto">
              {todasUnidades.map((u) => {
                const sel = unidadesTemp.includes(u);
                return (
                  <button
                    key={u}
                    type="button"
                    onClick={() =>
                      setUnidadesTemp((at) => (sel ? at.filter((i) => i !== u) : [...at, u]))
                    }
                    className={`flex items-center justify-between rounded-2xl px-4 py-3 text-left font-semibold transition-colors ${
                      sel ? "bg-black text-white" : "bg-[#f2f2f2] hover:bg-gray-200"
                    }`}
                  >
                    {u}
                    {sel && <CheckCircle2 size={16} />}
                  </button>
                );
              })}
            </div>
            <button type="button" onClick={salvarRegional} disabled={salvando} className={`${btnPrimary} mt-5`}>
              {salvando ? "Salvando..." : "Salvar unidades"}
            </button>
          </div>
        )}

        {/* ============ REMOVER TURMA ============ */}
        {tela === "r-turma" && (
          <div>
            <div className="mb-3 flex items-center gap-3 rounded-2xl bg-[#f2f2f2] px-4 py-3">
              <Search size={18} className="text-gray-400" />
              <input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar turma..."
                className="flex-1 bg-transparent text-[16px] outline-none"
              />
            </div>
            <div className="flex max-h-[50vh] flex-col gap-2 overflow-y-auto">
              {turmasRemover.map((t) => (
                <ItemLista
                  key={t.id}
                  titulo={t.turma}
                  subtitulo={`${t.unidade} · ${t.serie} · ${t.turno === "M" ? "Manhã" : "Tarde"}`}
                  editar={() => abrirEditor("turma", [{ id: "turma", label: "Nome da turma", value: t.turma }, { id: "serie", label: "Série", value: t.serie }, { id: "turno", label: "Turno", tipo: "select", value: t.turno || "M", opcoes: [["M", "Manhã"], ["T", "Tarde"]] }], async (v) => updateDoc(doc(db, "turmas_escolares", t.id), { turma: v.turma.trim(), serie: v.serie.trim(), turno: v.turno }))}
                  excluir={() => excluirTurma(t)}
                />
              ))}
              {turmasRemover.length === 0 && <Vazio>Nada encontrado.</Vazio>}
            </div>
          </div>
        )}

        {/* ============ REMOVER USUÁRIO ============ */}
        {tela === "r-usuario" && (
          <div>
            <div className="mb-3 flex items-center gap-3 rounded-2xl bg-[#f2f2f2] px-4 py-3">
              <Search size={18} className="text-gray-400" />
              <input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar usuário..."
                className="flex-1 bg-transparent text-[16px] outline-none"
              />
            </div>
            <div className="flex max-h-[50vh] flex-col gap-2 overflow-y-auto">
              {usuariosRemover.map((u) => (
                <ItemLista
                  key={u.id}
                  titulo={u.nome || "Sem nome"}
                  subtitulo={`${u.email || "—"}${
                    unidadesDoUsuario(u).length ? ` · ${unidadesDoUsuario(u).join(", ")}` : ""
                  }`}
                  excluir={() => excluirUsuario(u)}
                />
              ))}
              {usuariosRemover.length === 0 && <Vazio>Nenhum usuário encontrado.</Vazio>}
              {temMaisUsuarios && <div ref={sentinelaUsuariosRef} className="flex min-h-10 items-center justify-center py-3 text-xs text-gray-400">{carregandoMaisUsuarios ? "Carregando mais usuários..." : busca.trim() ? <button type="button" onClick={() => carregarPaginaUsuarios()} className="font-semibold underline">Buscar em mais usuários</button> : "Role para carregar mais usuários"}</div>}
            </div>
          </div>
        )}

        {/* ============ REMOVER UNIDADE ============ */}
        {tela === "r-unidade" && (
          <div>
            <div className="mb-3 flex items-center gap-3 rounded-2xl bg-[#f2f2f2] px-4 py-3">
              <Search size={18} className="text-gray-400" />
              <input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar unidade..."
                className="flex-1 bg-transparent text-[16px] outline-none"
              />
            </div>
            <div className="flex max-h-[50vh] flex-col gap-2 overflow-y-auto">
              {unidadesRemover.map((u) => {
                const registros = turmas.filter((t) => t.unidade === u);
                const unicos = [...new Map(registros.map((t) => [`${normalizarBusca(t.turma)}|${normalizarBusca(t.serie)}|${t.turno || ""}`, t])).values()];
                const expandida = unidadeExpandida === u;
                return <div key={u} className="rounded-2xl bg-[#f2f2f2] p-2">
                  <ItemLista titulo={u} subtitulo={`${unicos.length} ${unicos.length === 1 ? "turma cadastrada" : "turmas cadastradas"}`} onClick={() => setUnidadeExpandida(expandida ? null : u)} excluir={() => excluirUnidadeCompleta(u)} desabilitado={salvando} />
                  {expandida && <div className="mt-2 space-y-1 px-3 pb-2">{unicos.length ? unicos.map((t) => <ItemLista key={`${t.id}-${t.turma}`} titulo={t.turma} subtitulo={`${t.serie || "Série não informada"} · ${t.turno === "M" ? "Manhã" : t.turno === "T" ? "Tarde" : "Turno não informado"}${t.ativo === false ? " · Inativa" : ""}`} editar={() => abrirEditor("turma", [{ id: "turma", label: "Nome da turma", value: t.turma }, { id: "serie", label: "Série", value: t.serie }, { id: "turno", label: "Turno", tipo: "select", value: t.turno || "M", opcoes: [["M", "Manhã"], ["T", "Tarde"]] }], async (v) => updateDoc(doc(db, "turmas_escolares", t.id), { turma: v.turma.trim(), serie: v.serie.trim(), turno: v.turno }))} />) : <p className="text-xs text-gray-500">Nenhuma turma cadastrada no banco.</p>}</div>}
                </div>;
              })}
              {unidadesRemover.length === 0 && <Vazio>Nada encontrado.</Vazio>}
            </div>
          </div>
        )}

        {/* ============ REMOVER SEGMENTO ============ */}
        {tela === "r-materia" && (
          <div>
            <label className="mb-3 flex items-center gap-3 rounded-2xl bg-[#f2f2f2] px-4 py-3"><Search size={18} className="text-gray-400" /><input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar matéria..." className="flex-1 bg-transparent text-sm outline-none" /></label>
            <div className="flex max-h-[50vh] flex-col gap-2 overflow-y-auto">
              {carregandoMaterias ? <Vazio>Carregando matérias...</Vazio> : materias.filter((materia) => filtra(materia.nome, materia.key)).length === 0 ? <Vazio>Nenhuma matéria encontrada.</Vazio> : materias.filter((materia) => filtra(materia.nome, materia.key)).map((materia) => (
                <ItemLista
                  key={materia.key}
                  titulo={materia.nome}
                  subtitulo="Matéria"
                  editar={() => abrirEditor("matéria", [{ id: "nome", label: "Nome da matéria", value: materia.nome }], async (valores) => updateDoc(doc(db, "materias_db", materia.key), { nome: valores.nome.trim() }))}
                  excluir={() => excluirMateria(materia)}
                  desabilitado={salvando}
                />
              ))}
            </div>
          </div>
        )}

        {tela === "r-segmento" && (
          <div>
            <label className="mb-3 flex items-center gap-3 rounded-2xl bg-[#f2f2f2] px-4 py-3"><Search size={18} className="text-gray-400" /><input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar série ou segmento..." className="flex-1 bg-transparent text-sm outline-none" /></label>
            <div className="flex max-h-[50vh] flex-col gap-2 overflow-y-auto">
              {segmentos.filter((s) => filtra(s.nome, s.id)).length === 0 ? (
                <Vazio>Nenhum segmento cadastrado no banco.</Vazio>
              ) : (
                segmentos.filter((s) => filtra(s.nome, s.id)).map((s) => (
                  <ItemLista
                    key={s.id}
                    titulo={s.nome}
                    subtitulo="Série / Segmento"
                    editar={() => abrirEditor("segmento", [{ id: "nome", label: "Nome do segmento", value: s.nome }], async (v) => updateDoc(doc(db, "segmentos_db", s.id), { nome: v.nome.trim() }))}
                    excluir={() => handleExcluirSegmento(s.id, s.nome)}
                  />
                ))
              )}
            </div>
          </div>
        )}

        {/* ============ REMOVER CALENDÁRIO ============ */}
        {tela === "r-sincronismo" && (
          <div>
          <label className="mb-3 flex items-center gap-3 rounded-2xl bg-[#f2f2f2] px-4 py-3"><Search size={18} className="text-gray-400" /><input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar sincronismo..." className="flex-1 bg-transparent text-sm outline-none" /></label>
          <div className="flex max-h-[50vh] flex-col gap-2 overflow-y-auto">
            {sincronismos.filter((item) => filtra(item.nome, item.materiaNome, item.materia, item.ano)).length === 0 ? <Vazio>Nenhum sincronismo encontrado.</Vazio> : sincronismos.filter((item) => filtra(item.nome, item.materiaNome, item.materia, item.ano)).map((item) => (
              <ItemLista key={item.id} titulo={item.nome} subtitulo={`${item.materiaNome || item.materia} · ${item.ano}`} editar={() => abrirEditor("sincronismo", [{ id: "nome", label: "Nome", value: item.nome }, { id: "ano", label: "Ano", value: item.ano }], async (v) => updateDoc(doc(db, "sincronismos", item.id), { nome: v.nome.trim(), ano: String(v.ano).trim() }))} excluir={() => excluirSincronismo(item)} desabilitado={salvando} />
            ))}
          </div>
          </div>
        )}

        {tela === "r-calendario" && (
          <div>
            <label className="mb-3 flex items-center gap-3 rounded-2xl bg-[#f2f2f2] px-4 py-3"><Search size={18} className="text-gray-400" /><input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar calendário..." className="flex-1 bg-transparent text-sm outline-none" /></label>
            <div className="flex max-h-[50vh] flex-col gap-2 overflow-y-auto">
            {calendarios.filter((c) => filtra(c.nome, c.inicio, c.fim)).length === 0 ? (
              <Vazio>Nenhum calendário encontrado.</Vazio>
            ) : (
              calendarios.filter((c) => filtra(c.nome, c.inicio, c.fim)).map((c) => (
                <ItemLista
                  key={c.id}
                  titulo={c.nome}
                  subtitulo={`${fmt(c.inicio)} até ${fmt(c.fim)}`}
                  editar={() => abrirEditor("calendário", [{ id: "nome", label: "Nome", value: c.nome }, { id: "inicio", label: "Data inicial", tipo: "date", value: c.inicio }, { id: "fim", label: "Data final", tipo: "date", value: c.fim }], async (v) => updateDoc(doc(db, "calendarios", c.id), { nome: v.nome.trim(), inicio: v.inicio, fim: v.fim }))}
                  excluir={() => excluirCalendario(c)}
                />
              ))
            )}
            </div>
          </div>
        )}

        {/* ============ REMOVER EXCEÇÃO ============ */}
        {tela === "r-excecao" && !calSel && (
          <div>
            <p className="mb-3 text-sm text-gray-500">Escolha o calendário:</p>
            {listaCalendarios}
          </div>
        )}

        {tela === "r-excecao" && calSel && (
          <div>
          <label className="mb-3 flex items-center gap-3 rounded-2xl bg-[#f2f2f2] px-4 py-3"><Search size={18} className="text-gray-400" /><input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por motivo, unidade, série ou turma..." className="flex-1 bg-transparent text-sm outline-none" /></label>
          <div className="flex max-h-[50vh] flex-col gap-2 overflow-y-auto">
            {excecoesVisiveis(calSel).filter((e) => filtra(e.motivo, unidadeDaExcecao(e), e.serie, e.turma, e.tipo, e.dataInicio, e.dataFim)).length === 0 ? (
              <Vazio>Nenhuma exceção neste calendário.</Vazio>
            ) : (
              excecoesVisiveis(calSel).filter((e) => filtra(e.motivo, unidadeDaExcecao(e), e.serie, e.turma, e.tipo, e.dataInicio, e.dataFim)).map((e) => (
                <ItemLista
                  key={e.id}
                  titulo={`${fmt(e.dataInicio)}${
                    e.dataFim && e.dataFim !== e.dataInicio ? ` até ${fmt(e.dataFim)}` : ""
                  }`}
                  subtitulo={`${e.motivo} · ${unidadeDaExcecao(e) || "Todas as unidades"} · ${
                    e.tipo === "todas" ? "Toda a unidade" : e.tipo === "serie" ? e.serie : e.turma
                  }`}
                  editar={() => abrirEditor("exceção", [{ id: "dataInicio", label: "Data inicial", tipo: "date", value: e.dataInicio }, { id: "dataFim", label: "Data final", tipo: "date", value: e.dataFim || e.dataInicio }, { id: "motivo", label: "Motivo", value: e.motivo }], async (v) => updateDoc(doc(db, "calendarios", calSel.id), { excecoes: (calSel.excecoes || []).map((item) => item === e ? { ...item, dataInicio: v.dataInicio, dataFim: v.dataFim, motivo: v.motivo.trim() } : item) }))}
                  excluir={() => removerExcecao(e.id)}
                />
              ))
            )}
          </div>
          </div>
        )}
      </div>
    </div>
  );
}
