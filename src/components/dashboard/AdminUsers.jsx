import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import { Clock3, X } from "lucide-react";
import { collection, deleteDoc, doc, documentId, getDoc, getDocs, limit, onSnapshot, orderBy, query, startAfter, updateDoc, where } from "firebase/firestore";

import { auth, db } from "../../services/firebase";
import { deleteCachedData, getCachedData, saveCachedData } from "../../services/cache/cacheService";
import { loadCachedQueryOnce } from "../../services/cache/cacheSync";
import { useTurmas } from "../../hooks/useTurmas";
import { useUnidades } from "../../hooks/useUnidades";
import { useCalendario } from "../../hooks/useCalendario";
import { obterDataAtual, obterLimiteDePendencias, dataLocalString } from "../../config/dataAtual";
import { parseTurmasPorUnidade } from "../../utils/turmas";
import { classificarStatusCheck } from "../../utils/classDaySummary";
import { obterInicioVinculoTurma } from "../../utils/vinculosTurmaMateria";
import { obterAnoLetivoAtual } from "../../utils/anoLetivo";
import { sincronizarIndiceAtribuicoes } from "../../services/unitAssignmentIndex";

import UsersList from "./users/UsersList";
import UsersFilters from "./users/UsersFilters";
import StatusModal from "./users/StatusModal";
import PermissionsModal from "./users/PermissionsModal";
import SubjectsModal from "./users/SubjectsModal";
import DeleteModal from "./users/DeleteModal";
import CadastrarUsuario from "./users/CadastrarUsuario";
import TeacherProfileModal from "./TeacherProfileModal";
import { ChatModal } from "../../features/chat/components/ChatModal";
import { useChatModal } from "../../features/chat/hooks/useChatModal";
import { confirmarAcao, informarUsuario } from "../ConfirmSheetProvider";
import { useBottomSheet } from "../../hooks/useBottomSheet";
import { useAuth } from "../../hooks/useAuth";
import BottomSheetHandle from "./BottomSheetHandle";

const USUARIOS_POR_PAGINA = 10;
const CAMPOS_RESUMO_USUARIO = [
  "nome",
  "email",
  "cargo",
  "cargos",
  "unidade",
  "unidadesComando",
  "unidadesInativas",
  "status",
  "loginBloqueado",
  "acessoBloqueado",
  "tentativasSenha",
];

function decodificarValorFirestore(valor) {
  if (!valor || typeof valor !== "object") return undefined;
  if ("stringValue" in valor) return valor.stringValue;
  if ("booleanValue" in valor) return valor.booleanValue;
  if ("integerValue" in valor) return Number(valor.integerValue);
  if ("doubleValue" in valor) return Number(valor.doubleValue);
  if ("nullValue" in valor) return null;
  if ("arrayValue" in valor) return (valor.arrayValue.values || []).map(decodificarValorFirestore);
  if ("mapValue" in valor) {
    return Object.fromEntries(Object.entries(valor.mapValue.fields || {}).map(([chave, campo]) => [
      chave,
      decodificarValorFirestore(campo),
    ]));
  }
  return undefined;
}

async function consultarResumoUsuarios({ cursor = null, ids = null } = {}) {
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID;
  const usuarioAutenticado = auth.currentUser;
  if (!projectId || !usuarioAutenticado) {
    throw new Error("Não foi possível autenticar a consulta do diretório de usuários.");
  }

  const structuredQuery = {
    from: [{ collectionId: "users" }],
    select: { fields: CAMPOS_RESUMO_USUARIO.map((fieldPath) => ({ fieldPath })) },
    ...(ids?.length ? {
      where: {
        fieldFilter: {
          field: { fieldPath: "__name__" },
          op: "IN",
          value: {
            arrayValue: {
              values: ids.map((id) => ({
                referenceValue: `projects/${projectId}/databases/(default)/documents/users/${id}`,
              })),
            },
          },
        },
      },
      limit: ids.length,
    } : {
      orderBy: [{ field: { fieldPath: "__name__" }, direction: "ASCENDING" }],
      limit: USUARIOS_POR_PAGINA,
      ...(cursor ? {
        startAt: {
          before: false,
          values: [{
            referenceValue: `projects/${projectId}/databases/(default)/documents/users/${cursor}`,
          }],
        },
      } : {}),
    }),
  };
  const token = await usuarioAutenticado.getIdToken();
  const response = await fetch(
    `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents:runQuery`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ structuredQuery }),
    }
  );
  if (!response.ok) {
    const detalhe = await response.text();
    throw new Error(`Falha ao consultar o resumo dos usuários (${response.status}): ${detalhe.slice(0, 200)}`);
  }

  const resultados = await response.json();
  return resultados.flatMap((resultado) => {
    if (!resultado.document) return [];
    const nomeDocumento = resultado.document.name || "";
    const id = nomeDocumento.slice(nomeDocumento.lastIndexOf("/") + 1);
    const campos = Object.fromEntries(Object.entries(resultado.document.fields || {}).map(([chave, valor]) => [
      chave,
      decodificarValorFirestore(valor),
    ]));
    return [{ id, ...campos }];
  });
}

// --- FUNÇÕES AUXILIARES ---
function normalizarTexto(texto) {
  return String(texto || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

function obterUnidades(usuario) {
  const unidade = Array.isArray(usuario.unidade) ? usuario.unidade : String(usuario.unidade || "").split(",");
  return [
    ...new Set(
      [...unidade, ...(usuario.unidadesComando || [])].map((u) => String(u).trim()).filter(Boolean)
    ),
  ];
}

function obterStatus(usuario) {
  const cargos = usuario.cargos || [];
  if (cargos.includes("regional") || obterUnidades(usuario).length === 0) {
    return usuario.status || "Ativo";
  }
  const unidades = obterUnidades(usuario);
  const inativas = usuario.unidadesInativas || [];
  return unidades.some((u) => !inativas.includes(u)) ? "Ativo" : "Inativo";
}

function calcularProfessoresPendentesEmail(usuarios, checks, calendarios) {
  const calendario = calendarios?.[0];
  if (!calendario?.inicio || !calendario?.fim) return [];
  const limite = obterLimiteDePendencias(obterDataAtual());
  const inicio = new Date(`${String(calendario.inicio).slice(0, 10)}T12:00:00`);
  const fim = new Date(`${String(calendario.fim).slice(0, 10)}T12:00:00`);
  if (Number.isNaN(inicio.getTime()) || Number.isNaN(fim.getTime())) return [];
  const excecoes = Array.isArray(calendario.excecoes) ? calendario.excecoes : [];

  return usuarios.filter((professor) => {
    const cargos = [...(professor.cargos || []), professor.cargo].filter(Boolean).map(normalizarTexto);
    return cargos.includes("professor") && (professor.disciplinas || []).length > 0;
  }).map((professor) => {
    const unidades = [...new Set([
      ...String(professor.unidade || "").split(",").map((item) => item.trim()).filter(Boolean),
      ...Object.keys(parseTurmasPorUnidade(professor.turmas || {})),
    ])].filter((unidade) => !(professor.unidadesInativas || []).some((inativa) => normalizarTexto(inativa) === normalizarTexto(unidade)));
    const turmasPorUnidade = parseTurmasPorUnidade(professor.turmas || {});
    const inicioPorUnidade = new Map(unidades.map((unidade) => {
      const turmasDaUnidade = Object.entries(turmasPorUnidade)
        .find(([nome]) => normalizarTexto(nome) === normalizarTexto(unidade))?.[1] || [];
      const inicios = turmasDaUnidade.map((turma) => obterInicioVinculoTurma(professor, unidade, turma));
      const inicio = inicios.length && inicios.every(Boolean) ? inicios.sort()[0] : "";
      return [normalizarTexto(unidade), inicio];
    }));
    const criadoEm = professor.criadoEm?.toDate?.() || new Date(professor.criadoEm || 0);
    const cadastro = Number.isNaN(criadoEm.getTime()) ? "1970-01-01" : dataLocalString(criadoEm);
    let quantidadePendencias = 0;
    const diaIteracao = new Date(inicio);
    while (diaIteracao <= fim) {
      const dia = dataLocalString(diaIteracao);
      if (dia >= cadastro && dia <= limite && diaIteracao.getDay() !== 0 && diaIteracao.getDay() !== 6) {
        for (const unidade of unidades) {
          const inicioUnidade = inicioPorUnidade.get(normalizarTexto(unidade));
          if (inicioUnidade && dia < inicioUnidade) continue;
          const temCheck = checks.some((check) => {
            const tipo = normalizarTexto(check.tipo);
            const valido = classificarStatusCheck(check) !== null;
            if (!valido || (tipo === "justificativa" && check.decisaoJustificativa !== "aprovada") || check.dataReal !== dia || normalizarTexto(check.unidade) !== normalizarTexto(unidade)) return false;
            return check.professorUid ? check.professorUid === professor.id : normalizarTexto(check.professorEmail) === normalizarTexto(professor.email);
          });
          const emExcecao = excecoes.some((excecao) => {
            const de = String(excecao.dataInicio || "").slice(0, 10);
            const ate = String(excecao.dataFim || excecao.dataInicio || "").slice(0, 10);
            return dia >= de && dia <= ate && (!excecao.unidade || normalizarTexto(excecao.unidade) === normalizarTexto(unidade));
          });
          if (!temCheck && !emExcecao) quantidadePendencias++;
        }
      }
      diaIteracao.setDate(diaIteracao.getDate() + 1);
    }
    return { id: professor.id, nome: professor.nome || professor.email, email: professor.email, unidadesPendentes: unidades, quantidadePendencias };
  }).filter((professor) => professor.quantidadePendencias > 0)
    .sort((a, b) => b.quantidadePendencias - a.quantidadePendencias || a.nome.localeCompare(b.nome, "pt-BR"));
}

export default function AdminUsers({
  unidadesEscopo,
  perfilAtivo,
  currentUser: propCurrentUser,
  onBack,
  onChat,
  onFamily,
  onProfileOpen,
  onDirects,
  onReports,
}) {
  const anoLetivo = obterAnoLetivoAtual();
  const { user } = useAuth();
  const currentUser = propCurrentUser || user;

  const [modalStatus, setModalStatus] = useState(null);
  const [lembreteAberto, setLembreteAberto] = useState(false);
  const chat = useChatModal();
  const { todas: todasTurmasDb } = useTurmas({ enabled: Boolean(modalStatus) });
  const { todasUnidades } = useUnidades({ enabled: Boolean(modalStatus) });
  const { calendarios, carregandoCalendarios, erroCarregamento: erroCalendarios } = useCalendario(lembreteAberto);

  const [users, setUsers] = useState([]);
  const [usersScope, setUsersScope] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [processando, setProcessando] = useState(false);
  const [erroUsuarios, setErroUsuarios] = useState("");

  const [isCadastroOpen, setIsCadastroOpen] = useState(false);

  const [busca, setBusca] = useState("");
  const [filtroCargo, setFiltroCargo] = useState("todos");
  const [filtroUnidade, setFiltroUnidade] = useState([]);
  const [filtroStatus, setFiltroStatus] = useState("todos");
  const [filtroRegional, setFiltroRegional] = useState([]);
  const [paginaAtual, setPaginaAtual] = useState(1);

  const [carregandoMaisUsuarios, setCarregandoMaisUsuarios] = useState(false);
  const [temMaisUsuarios, setTemMaisUsuarios] = useState(true);
  const usuariosRef = useRef([]);
  const metadadosCacheRef = useRef({});

  const [modalPermissoes, setModalPermissoes] = useState(null);
  const [modalMaterias, setModalMaterias] = useState(null);
  const [deleteUser, setDeleteUser] = useState(null);
  const [perfilProfessor, setPerfilProfessor] = useState(null);
  const [perfilProfessorModo, setPerfilProfessorModo] = useState("historico");
  const [professoresPendentesEmail, setProfessoresPendentesEmail] = useState([]);
  const [usuariosLembrete, setUsuariosLembrete] = useState(null);
  const [checksLembrete, setChecksLembrete] = useState(null);
  const [destinatariosLembrete, setDestinatariosLembrete] = useState([]);
  const [unidadesLembrete, setUnidadesLembrete] = useState([]);
  const [carregandoPendentesEmail, setCarregandoPendentesEmail] = useState(false);
  const [mensagemLembrete, setMensagemLembrete] = useState("Olá! Este é um lembrete para realizar o check das suas aulas pendentes. Acesse o Sincronismo Pedagógico para atualizar seus registros.");
  const [resultadoLembrete, setResultadoLembrete] = useState("");
  const destinatariosLembreteInicializadosRef = useRef(false);
  const { closing: lembreteFechando, close: fecharLembrete } = useBottomSheet(() => setLembreteAberto(false), 280, lembreteAberto);

  const isAdminOrNucleo = ["admin", "administrador", "nucleo"].includes(perfilAtivo);
  const podeGerenciar = ["admin", "nucleo", "regional"].includes(perfilAtivo);
  const ehRegional = perfilAtivo === "regional";
  const ehDirecao = ["diretor", "coordenador"].includes(perfilAtivo);
  const chaveCacheUsers = "users:directory:summary";
  const chaveCacheDetalheUsuario = (uid) => `users:detail:${uid}`;

  function resumirUsuario(usuario) {
    return {
      id: usuario.id,
      nome: usuario.nome || "Sem nome",
      email: usuario.email || "Sem e-mail",
      cargos: Array.isArray(usuario.cargos) ? usuario.cargos : usuario.cargo ? [usuario.cargo] : ["professor"],
      cargo: usuario.cargo || "",
      unidade: usuario.unidade || "",
      unidadesComando: usuario.unidadesComando || [],
      unidadesInativas: usuario.unidadesInativas || [],
      status: usuario.status || "Ativo",
      loginBloqueado: usuario.loginBloqueado === true,
      acessoBloqueado: usuario.acessoBloqueado === true,
      tentativasSenha: Number(usuario.tentativasSenha || 0),
    };
  }

  function mapearUsuarioCompleto(documento) {
    const data = documento.data();
    const usuario = { id: documento.id, ...data };
    return {
      ...usuario,
      ...resumirUsuario(usuario),
      cpf: data.cpf || "",
      username: data.username || "",
      photoURL: data.photoURL || data.fotoURL || data.photoUrl || data.avatarURL || data.imagem || "",
    };
  }

  async function carregarUsuariosLembrete() {
    const lista = [];
    let cursor = null;
    let temMais = true;
    while (temMais) {
      const pagina = await getDocs(query(
        collection(db, "users"),
        orderBy(documentId()),
        ...(cursor ? [startAfter(cursor)] : []),
        limit(USUARIOS_POR_PAGINA)
      ));
      lista.push(...pagina.docs.map(mapearUsuarioCompleto));
      cursor = pagina.docs.at(-1) || null;
      temMais = pagina.size === USUARIOS_POR_PAGINA;
    }
    return lista;
  }

  const atualizarUsuarios = useCallback((atualizar) => {
    const novos = typeof atualizar === "function" ? atualizar(usuariosRef.current) : atualizar;
    usuariosRef.current = novos;
    setUsers(novos);
    return novos;
  }, []);

  async function carregarPerfilCompleto(usuario) {
    const chaveDetalhe = chaveCacheDetalheUsuario(usuario.id);
    const cached = await getCachedData(currentUser.uid, chaveDetalhe);
    if (cached?.data) return cached.data;
    const snapshot = await getDoc(doc(db, "users", usuario.id));
    if (!snapshot.exists()) throw new Error("O perfil deste usuário não existe mais.");
    const perfilAtual = mapearUsuarioCompleto(snapshot);
    await saveCachedData(currentUser.uid, chaveDetalhe, perfilAtual);
    return perfilAtual;
  }

  async function abrirModalComPerfilAtual(usuario, setModal) {
    try {
      setModal(await carregarPerfilCompleto(usuario));
    } catch (error) {
      console.error("Erro ao carregar o perfil atualizado do usuário:", error);
      informarUsuario("Não foi possível carregar os vínculos atualizados deste usuário.", "Falha ao carregar perfil");
    }
  }

  async function abrirPerfilProfessor(usuario, modo) {
    try {
      setPerfilProfessor(await carregarPerfilCompleto(usuario));
      setPerfilProfessorModo(modo);
    } catch (error) {
      console.error("Erro ao carregar o perfil do professor:", error);
      informarUsuario("Não foi possível carregar os dados deste professor.", "Falha ao carregar perfil");
    }
  }

  async function sincronizarUsuarios(revisionAlvo, databaseUpdatedAt = null) {
    let revision = Number(metadadosCacheRef.current.revision || 0);
    while (revision < revisionAlvo) {
      const mudancas = await getDocs(query(
        collection(db, "_sync_changes", "users", "items"),
        where("revision", ">", revision),
        where("revision", "<=", revisionAlvo),
        orderBy("revision", "asc"),
        limit(50)
      ));
      if (mudancas.empty) break;
      const alteracoes = mudancas.docs.map((mudanca) => ({
        id: mudanca.data().entityId,
        revision: mudanca.data().revision,
      }));
      const perfisPorId = new Map();
      for (let indice = 0; indice < alteracoes.length; indice += 30) {
        const ids = alteracoes.slice(indice, indice + 30).map((alteracao) => alteracao.id);
        const perfis = await consultarResumoUsuarios({ ids });
        perfis.forEach((perfil) => perfisPorId.set(perfil.id, resumirUsuario(perfil)));
      }
      await Promise.all(alteracoes.map(({ id }) =>
        deleteCachedData(currentUser.uid, chaveCacheDetalheUsuario(id))
      ));
      const documentos = alteracoes.map(({ id, revision }) => ({
        id,
        user: perfisPorId.get(id) || null,
        revision,
      }));
      const porId = new Map(usuariosRef.current.map((usuario) => [usuario.id, usuario]));
      documentos.forEach(({ id, user }) => user ? porId.set(id, user) : porId.delete(id));
      const lista = [...porId.values()];
      atualizarUsuarios(lista);
      revision = Number(mudancas.docs[mudancas.docs.length - 1].data().revision);
      metadadosCacheRef.current = {
        ...metadadosCacheRef.current,
        revision,
        ...(databaseUpdatedAt ? { databaseUpdatedAt } : {}),
      };
      await saveCachedData(currentUser.uid, chaveCacheUsers, lista, metadadosCacheRef.current);
    }
    if (revision < revisionAlvo) {
      revision = revisionAlvo;
      metadadosCacheRef.current = {
        ...metadadosCacheRef.current,
        revision,
        ...(databaseUpdatedAt ? { databaseUpdatedAt } : {}),
      };
      await saveCachedData(currentUser.uid, chaveCacheUsers, usuariosRef.current, metadadosCacheRef.current);
    }
  }

  async function carregarMaisUsuarios(force = false) {
    if (!currentUser?.uid || carregandoMaisUsuarios || !temMaisUsuarios || (!force && erroUsuarios)) return;
    setCarregandoMaisUsuarios(true);
    try {
      const cursor = metadadosCacheRef.current.lastDocumentId;
      const pagina = await consultarResumoUsuarios({ cursor });
      const porId = new Map(usuariosRef.current.map((usuario) => [usuario.id, usuario]));
      pagina.forEach((usuario) => porId.set(usuario.id, resumirUsuario(usuario)));
      const lista = [...porId.values()];
      atualizarUsuarios(lista);
      const ultimoId = pagina[pagina.length - 1]?.id || cursor || null;
      metadadosCacheRef.current = {
        ...metadadosCacheRef.current,
        lastDocumentId: ultimoId,
        hasMore: pagina.length === USUARIOS_POR_PAGINA,
      };
      setTemMaisUsuarios(metadadosCacheRef.current.hasMore);
      setUsersScope(`${currentUser.uid}:${chaveCacheUsers}`);
      await saveCachedData(currentUser.uid, chaveCacheUsers, lista, metadadosCacheRef.current);
      setErroUsuarios("");
    } catch (error) {
      console.error("Erro ao buscar a próxima página de usuários:", error);
      setErroUsuarios("Não foi possível carregar mais usuários.");
    } finally {
      setCarregando(false);
      setCarregandoMaisUsuarios(false);
    }
  }

  useEffect(() => {
    if (!currentUser?.uid) {
      usuariosRef.current = [];
      metadadosCacheRef.current = {};
      setUsers([]);
      setCarregando(false);
      return undefined;
    }
    let active = true;
    let stopIndex = () => {};
    setCarregando(true);
    usuariosRef.current = [];
    metadadosCacheRef.current = {};
    setTemMaisUsuarios(true);
    async function iniciar() {
      try {
        const record = await getCachedData(currentUser.uid, chaveCacheUsers);
        if (!active) return;
        if (record) {
          const usuariosResumo = record.data.map(resumirUsuario);
          atualizarUsuarios(usuariosResumo);
          metadadosCacheRef.current = record.metadata || {};
          setTemMaisUsuarios(record.metadata?.hasMore !== false);
          setUsersScope(`${currentUser.uid}:${chaveCacheUsers}`);
          setCarregando(false);
          await saveCachedData(currentUser.uid, chaveCacheUsers, usuariosResumo, metadadosCacheRef.current);
        }
        let index;
        try {
          index = await getDoc(doc(db, "_sync_indexes", "users"));
        } catch (error) {
          console.error("Não foi possível consultar o índice de usuários:", error);
          if (!record) throw error;
          return;
        }
        if (record) {
          if (index.exists() && Number(index.data().revision || 0) > Number(record.metadata?.revision || 0)) {
            await sincronizarUsuarios(Number(index.data().revision), index.data().updatedAt);
          }
        } else {
          metadadosCacheRef.current = {
            revision: Number(index.data()?.revision || 0),
            databaseUpdatedAt: index.data()?.updatedAt || null,
          };
          await carregarMaisUsuarios();
        }
        if (!active) return;
        stopIndex = onSnapshot(doc(db, "_sync_indexes", "users"), (snapshot) => {
          if (active && snapshot.exists() && Number(snapshot.data().revision || 0) > Number(metadadosCacheRef.current.revision || 0)) {
            sincronizarUsuarios(Number(snapshot.data().revision), snapshot.data().updatedAt).catch((error) => {
              console.error("Erro ao sincronizar alterações de usuários:", error);
              if (active) setErroUsuarios("Não foi possível atualizar a lista de usuários.");
            });
          }
        }, (error) => console.error("Erro ao observar o índice de usuários:", error));
      } catch (error) {
        console.error("Erro ao inicializar usuários:", error);
        if (active) {
          setErroUsuarios("Não foi possível carregar os usuários.");
          setCarregando(false);
        }
      }
    }
    iniciar();
    return () => { active = false; stopIndex(); };
  }, [atualizarUsuarios, currentUser?.uid, chaveCacheUsers]);

  const usersAtivos = usersScope === `${currentUser?.uid}:${chaveCacheUsers}` ? users : [];

  const regionaisDisponiveis = useMemo(() => {
    return usersAtivos
      .filter((u) => u.cargos.includes("regional"))
      .map((u) => ({ id: u.id, nome: u.nome, unidades: u.unidadesComando || [] }))
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  }, [usersAtivos]);

  const cargosDisponiveis = useMemo(() => {
    return [...new Set(usersAtivos.filter((u) => !u.cargos.includes("admin")).flatMap((u) => u.cargos || []))].sort(
      (a, b) => a.localeCompare(b, "pt-BR")
    );
  }, [usersAtivos]);

  const usersVisiveis = useMemo(() => {
    return usersAtivos.filter((u) => {
      if (currentUser && u.id === currentUser.uid) return false;
      if (u.cargos.some((cargo) => ["admin", "administrador"].includes(String(cargo).toLowerCase()))) return false;
      if (ehDirecao || ehRegional) {
        if (ehDirecao && !u.cargos.includes("professor")) return false;
        const unidadesDoUser = obterUnidades(u);
        if (!unidadesDoUser.some((uni) => (unidadesEscopo || []).includes(uni))) return false;
      }
      return true;
    });
  }, [usersAtivos, ehRegional, ehDirecao, unidadesEscopo, currentUser]);

  const desbloquearLogin = async (alvo) => {
    try {
      const idToken = await auth.currentUser?.getIdToken();
      const resp = await fetch("/api/login-attempt", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({ action: "unlock", uid: alvo.id }),
      });
      const dados = await resp.json().catch(() => null);
      if (!resp.ok || !dados?.success) throw new Error(dados?.message || "Falha ao desbloquear");
      atualizarUsuarios((atuais) => atuais.map((item) => item.id === alvo.id ? {
        ...item,
        loginBloqueado: false,
        acessoBloqueado: false,
        tentativasSenha: 0,
      } : item));
      await deleteCachedData(currentUser.uid, chaveCacheDetalheUsuario(alvo.id));
    } catch (error) {
      console.error("Erro ao desbloquear login:", error);
      informarUsuario("Não foi possível desbloquear o login deste professor.", "Falha ao desbloquear");
    }
  };

  const alterarBloqueioAcesso = async (alvo) => {
    try {
      const bloqueioAtivo = alvo.acessoBloqueado || alvo.loginBloqueado || Number(alvo.tentativasSenha || 0) >= 3;
      const bloquear = !bloqueioAtivo;
      const dadosAcesso = bloquear
        ? { acessoBloqueado: true }
        : { acessoBloqueado: false, tentativasSenha: 0, loginBloqueado: false };
      await updateDoc(doc(db, "users", alvo.id), dadosAcesso);
      atualizarUsuarios((atuais) => atuais.map((item) => item.id === alvo.id ? {
        ...item,
        acessoBloqueado: bloquear,
        loginBloqueado: bloquear ? item.loginBloqueado : false,
        tentativasSenha: bloquear ? Number(item.tentativasSenha || 0) : 0,
      } : item));
      await deleteCachedData(currentUser.uid, chaveCacheDetalheUsuario(alvo.id));
    } catch (error) {
      console.error("Erro ao alterar bloqueio de acesso:", error);
      informarUsuario("Não foi possível alterar o acesso desta pessoa.", "Falha ao bloquear acesso");
    }
  };

  useEffect(() => {
    if (!isAdminOrNucleo || !lembreteAberto || !currentUser?.uid) return undefined;
    let cancelado = false;
    setCarregandoPendentesEmail(true);
    setResultadoLembrete("");
    setProfessoresPendentesEmail([]);
    setUsuariosLembrete(null);
    setChecksLembrete(null);
    destinatariosLembreteInicializadosRef.current = false;
    const chaveChecks = `checks:gestao:${perfilAtivo}`;
    loadCachedQueryOnce(currentUser.uid, chaveChecks, collection(db, "checks"), (snapshot) => snapshot.docs.map((item) => ({ id: item.id, ...item.data() })), (checks) => {
      if (!cancelado) setChecksLembrete(checks);
    }, (error) => {
      console.error("Erro ao carregar checks para o lembrete:", error);
      if (!cancelado) { setResultadoLembrete(error?.message || "Não foi possível carregar as pendências."); setCarregandoPendentesEmail(false); }
    });
    carregarUsuariosLembrete().then((usuarios) => {
      if (!cancelado) setUsuariosLembrete(usuarios);
    }).catch((error) => {
      console.error("Erro ao carregar usuários para o lembrete:", error);
      if (!cancelado) {
        setResultadoLembrete("Não foi possível carregar a lista completa de professores.");
        setCarregandoPendentesEmail(false);
      }
    });
    return () => { cancelado = true; };
  }, [lembreteAberto, currentUser?.uid, perfilAtivo, isAdminOrNucleo]);

  useEffect(() => {
    if (!lembreteAberto || usuariosLembrete === null || checksLembrete === null || carregandoCalendarios) return;
    if (erroCalendarios) {
      setResultadoLembrete("Não foi possível carregar o calendário para calcular as pendências.");
      setCarregandoPendentesEmail(false);
      return;
    }
    if (!calendarios.length) {
      setResultadoLembrete("Cadastre um calendário letivo para calcular as pendências.");
      setProfessoresPendentesEmail([]);
      setDestinatariosLembrete([]);
      setCarregandoPendentesEmail(false);
      return;
    }
    const professores = calcularProfessoresPendentesEmail(usuariosLembrete, checksLembrete, calendarios);
    setResultadoLembrete("");
    setProfessoresPendentesEmail(professores);
    if (!destinatariosLembreteInicializadosRef.current) {
      setDestinatariosLembrete(professores.map((professor) => professor.id));
      destinatariosLembreteInicializadosRef.current = true;
    } else {
      const idsPendentes = new Set(professores.map((professor) => professor.id));
      setDestinatariosLembrete((atuais) => atuais.filter((id) => idsPendentes.has(id)));
    }
    setCarregandoPendentesEmail(false);
  }, [lembreteAberto, usuariosLembrete, checksLembrete, calendarios, carregandoCalendarios, erroCalendarios]);

  const professoresSelecionadosLembrete = professoresPendentesEmail.filter((professor) =>
    destinatariosLembrete.includes(professor.id)
    && (!unidadesLembrete.length || professor.unidadesPendentes.some((unidade) => unidadesLembrete.includes(unidade)))
  );
  const destinatariosEmailLembrete = professoresSelecionadosLembrete.filter((professor) =>
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(professor.email || "").trim())
  );

  function abrirRascunhoGmail() {
    const selecionados = professoresSelecionadosLembrete;
    const destinatarios = destinatariosEmailLembrete;
    const semEmail = selecionados.length - destinatarios.length;
    if (!selecionados.length) {
      setResultadoLembrete("Selecione ao menos um professor com pendências.");
      return;
    }
    if (!destinatarios.length) {
      setResultadoLembrete("Os professores selecionados não possuem um e-mail válido cadastrado.");
      return;
    }
    if (!mensagemLembrete.trim()) {
      setResultadoLembrete("Escreva uma mensagem antes de abrir o Gmail.");
      return;
    }
    const parametros = new URLSearchParams({
      view: "cm",
      fs: "1",
      bcc: destinatarios.map((professor) => professor.email.trim()).join(","),
      su: "Lembrete de check de aulas pendentes",
      body: mensagemLembrete.trim(),
    });
    const urlGmail = `https://mail.google.com/mail/u/0/?${parametros.toString()}`;
    const janela = window.open(urlGmail, "_blank");
    if (!janela) {
      setResultadoLembrete("O navegador bloqueou a nova guia do Gmail. Permita pop-ups para abrir o rascunho.");
      return;
    }
    janela.opener = null;
    setResultadoLembrete(`Rascunho aberto no Gmail para ${destinatarios.length} professor(es).${semEmail ? ` ${semEmail} selecionado(s) sem e-mail cadastrado foram ignorados.` : ""} Revise e clique em Enviar no Gmail.`);
  }
  
  const unidadesUnicas = useMemo(() => {
    let unidades = usersVisiveis.flatMap(obterUnidades);
    if (filtroRegional.length > 0) {
      const permitidas = regionaisDisponiveis
        .filter((r) => filtroRegional.includes(r.id))
        .flatMap((r) => r.unidades || []);
      unidades = unidades.filter((u) => permitidas.includes(u));
    }
    return [...new Set(unidades)].sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [usersVisiveis, filtroRegional, regionaisDisponiveis]);

  const usersFiltrados = useMemo(() => {
    const termoBusca = normalizarTexto(busca);
    return usersVisiveis
      .filter((u) => {
        const matchBusca = normalizarTexto(u.nome).includes(termoBusca) || normalizarTexto(u.email).includes(termoBusca);
        const matchCargo = filtroCargo === "todos" || u.cargos.includes(filtroCargo);
        const unidadesDoUser = obterUnidades(u);
        const matchUnidade = filtroUnidade.length === 0 || unidadesDoUser.some((uni) => filtroUnidade.includes(uni));
        const matchStatus = filtroStatus === "todos" || obterStatus(u) === filtroStatus;
        let matchRegional = true;
        if (filtroRegional.length > 0) {
          const unidadesRegionais = regionaisDisponiveis
            .filter((r) => filtroRegional.includes(r.id))
            .flatMap((r) => r.unidades || []);
          matchRegional = filtroRegional.includes(u.id) || unidadesDoUser.some((uni) => unidadesRegionais.includes(uni));
        }
        return matchBusca && matchCargo && matchUnidade && matchStatus && matchRegional;
      })
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  }, [usersVisiveis, busca, filtroCargo, filtroUnidade, filtroStatus, filtroRegional, regionaisDisponiveis]);

  const usersPaginados = useMemo(() => {
    const inicio = (paginaAtual - 1) * USUARIOS_POR_PAGINA;
    return usersFiltrados.slice(inicio, inicio + USUARIOS_POR_PAGINA);
  }, [usersFiltrados, paginaAtual]);

  const filtrosAtivos = Boolean(busca.trim() || filtroCargo !== "todos" || filtroUnidade.length || filtroStatus !== "todos" || filtroRegional.length);

  const totalPaginas = useMemo(() => {
    const paginasCarregadas = Math.ceil(usersFiltrados.length / USUARIOS_POR_PAGINA);
    if (filtrosAtivos) return Math.max(1, paginasCarregadas);
    return Math.max(paginaAtual, paginasCarregadas, temMaisUsuarios ? paginaAtual + 1 : paginaAtual);
  }, [usersFiltrados.length, filtrosAtivos, paginaAtual, temMaisUsuarios]);

  useEffect(() => {
    setPaginaAtual(1);
  }, [busca, filtroCargo, filtroUnidade, filtroStatus, filtroRegional]);

  const irParaPagina = async (pagina) => {
    const alvo = Math.max(1, pagina);
    const necessario = alvo * USUARIOS_POR_PAGINA;
    while (usuariosRef.current.length < necessario && metadadosCacheRef.current.hasMore !== false) {
      await carregarMaisUsuarios(true);
    }
    setPaginaAtual(alvo);
  };

  useEffect(() => {
    if (filtroUnidade.some((u) => !unidadesUnicas.includes(u))) {
      setFiltroUnidade((atual) => atual.filter((u) => unidadesUnicas.includes(u)));
    }
  }, [unidadesUnicas, filtroUnidade]);

  const confirmarMudancaStatus = async (unidadesInativas, turmasInativas, anoSelecionado = anoLetivo) => {
    if (!(await confirmarAcao({
      title: `Confirmar alterações · ${anoSelecionado}`,
      message: `Salvar estas alterações de unidades e turmas somente para o ano letivo ${anoSelecionado}.\n\nOs registros dos anos anteriores não serão alterados.`,
      confirmLabel: "Salvar deste ano",
    }))) return false;
    setProcessando(true);
    try {
      const unidadesInativasPorAno = {
        ...(modalStatus.unidadesInativasPorAno || {}),
        [anoSelecionado]: unidadesInativas,
      };
      const turmasInativasPorAno = {
        ...(modalStatus.turmasInativasPorAno || {}),
        [anoSelecionado]: turmasInativas,
      };
      await updateDoc(doc(db, "users", modalStatus.id), {
        unidadesInativas,
        turmasInativas,
        unidadesInativasPorAno,
        turmasInativasPorAno,
      });
      await saveCachedData(currentUser.uid, chaveCacheDetalheUsuario(modalStatus.id), {
        ...modalStatus,
        unidadesInativas,
        turmasInativas,
        unidadesInativasPorAno,
        turmasInativasPorAno,
      });
      atualizarUsuarios((prev) => prev.map((u) => (u.id === modalStatus.id
        ? { ...u, unidadesInativas }
        : u)));
      return true;
    } catch {
      informarUsuario("Erro ao mudar status.", "Não foi possível salvar");
      return false;
    } finally { setProcessando(false); }
  };

  const confirmarCargos = async (cargosFinais) => {
    setProcessando(true);
    try {
      await updateDoc(doc(db, "users", modalPermissoes.id), { cargos: cargosFinais });
      await saveCachedData(currentUser.uid, chaveCacheDetalheUsuario(modalPermissoes.id), {
        ...modalPermissoes,
        cargos: cargosFinais,
      });
      atualizarUsuarios((prev) => prev.map((u) => (u.id === modalPermissoes.id ? { ...u, cargos: cargosFinais } : u)));
      return true;
    } catch {
      informarUsuario("Erro ao salvar cargos.", "Não foi possível salvar");
      return false;
    } finally { setProcessando(false); }
  };

  const confirmarMaterias = async (disciplinas, anoSelecionado = anoLetivo) => {
    if (!modalMaterias) return;
    if (!(await confirmarAcao({
      title: `Confirmar matérias · ${anoSelecionado}`,
      message: `Salvar as matérias do professor somente para o ano letivo ${anoSelecionado}.\n\nOs registros dos anos anteriores não serão alterados.`,
      confirmLabel: "Salvar deste ano",
    }))) return false;
    setProcessando(true);
    try {
      const normalizadas = [...new Set(disciplinas.filter(Boolean))];
      const disciplinasPorAno = {
        ...(modalMaterias.disciplinasPorAno || {}),
        [anoSelecionado]: normalizadas,
      };
      await updateDoc(doc(db, "users", modalMaterias.id), {
        disciplinas: normalizadas,
        disciplinasPorAno,
      });
      await saveCachedData(currentUser.uid, chaveCacheDetalheUsuario(modalMaterias.id), {
        ...modalMaterias,
        disciplinas: normalizadas,
        disciplinasPorAno,
      });
      return true;
    } catch (error) {
      console.error("Erro ao atualizar matérias do professor:", error);
      informarUsuario("Não foi possível salvar as matérias do professor.", "Não foi possível salvar");
      return false;
    } finally { setProcessando(false); }
  };

  const confirmarExclusao = async () => {
    setProcessando(true);
    try {
      await deleteDoc(doc(db, "users", deleteUser.id));
      await deleteCachedData(currentUser.uid, chaveCacheDetalheUsuario(deleteUser.id));
      atualizarUsuarios((prev) => prev.filter((u) => u.id !== deleteUser.id));
      return true;
    } catch {
      informarUsuario("Erro ao excluir usuário.", "Não foi possível excluir");
      return false;
    } finally { setProcessando(false); }
  };

  const adicionarUnidade = async (userId, novasUnidades, novaStringTurmas, anoSelecionado = anoLetivo) => {
    if (!(await confirmarAcao({
      title: `Confirmar vínculo · ${anoSelecionado}`,
      message: `Vincular esta unidade/turma somente ao ano letivo ${anoSelecionado}.\n\nOs vínculos dos anos anteriores não serão alterados.`,
      confirmLabel: "Vincular deste ano",
    }))) return false;
    try {
      const usuario = users.find((item) => item.id === userId);
      const unidadesPorAno = {
        ...(usuario?.unidadesPorAno || {}),
        [anoSelecionado]: novasUnidades,
      };
      const turmasPorAno = {
        ...(usuario?.turmasPorAno || {}),
        [anoSelecionado]: novaStringTurmas,
      };
      await updateDoc(doc(db, "users", userId), {
        unidade: novasUnidades,
        turmas: novaStringTurmas,
        unidadesPorAno,
        turmasPorAno,
      });
      await sincronizarIndiceAtribuicoes(userId, {
        ...usuario,
        unidade: novasUnidades,
        unidadesPorAno,
      });
      await saveCachedData(currentUser.uid, chaveCacheDetalheUsuario(userId), {
        ...modalStatus,
        unidade: novasUnidades,
        turmas: novaStringTurmas,
        unidadesPorAno,
        turmasPorAno,
      });
      atualizarUsuarios((prev) => prev.map((u) => (u.id === userId
        ? { ...u, unidade: novasUnidades }
        : u)));
      setModalStatus((prev) => prev ? {
        ...prev,
        unidade: novasUnidades,
        turmas: novaStringTurmas,
        unidadesPorAno,
        turmasPorAno,
      } : prev);
      return true;
    } catch (error) {
      console.error("Erro ao vincular unidade ou turma ao usuário:", error);
      informarUsuario("Não foi possível salvar a unidade ou turma deste usuário.", "Não foi possível salvar");
      return false;
    }
  };

  return (
    <div className="w-full min-w-0 animate-fade-in p-5 font-sans h-[740px]">
     
      <div className="w-full">
        
        {/* Cabeçalho da Página */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#111]">Usuários</h1>
            <p className="text-gray-500 text-sm mt-1">Gerencie os acessos, permissões e vínculos da sua equipe.</p>
          </div>
          <button 
            onClick={() => setIsCadastroOpen(true)} 
            className="bg-[#111] text-white px-5 py-2.5 rounded-xl text-sm font-semibold hover:bg-black transition-colors shadow-sm shrink-0"
          >
            Novo Usuário
          </button>
        </div>

        <UsersFilters
          busca={busca}
          setBusca={setBusca}
          filtroCargo={filtroCargo}
          setFiltroCargo={setFiltroCargo}
          filtroStatus={filtroStatus}
          setFiltroStatus={setFiltroStatus}
          filtroRegional={filtroRegional}
          setFiltroRegional={setFiltroRegional}
          filtroUnidade={filtroUnidade}
          setFiltroUnidade={setFiltroUnidade}
          regionaisDisponiveis={regionaisDisponiveis}
          unidadesDisponiveis={unidadesUnicas}
          cargosDisponiveis={cargosDisponiveis}
        />

        {/* Aviso de Lembrete */}
        {isAdminOrNucleo && (
          <section className="mb-6 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-semibold text-gray-900 text-sm">Lembrete de check</h2>
              <p className="text-xs text-gray-500 mt-0.5">Prepare um e-mail para professores com checks pendentes.</p>
            </div>
            <button 
              type="button" 
              onClick={() => setLembreteAberto(true)} 
              className="rounded-xl bg-gray-100 px-4 py-2.5 text-xs font-bold text-gray-800 hover:bg-gray-200 transition-colors shrink-0"
            >
              Disparar lembrete
            </button>
          </section>
        )}

        {/* Modal de Lembrete */}
        {lembreteAberto && isAdminOrNucleo && typeof document !== "undefined" && createPortal(
          <div className={`bottom-sheet-backdrop fixed inset-0 z-[2147483000] flex items-end justify-center bg-gray-950/35 backdrop-blur-sm ${lembreteFechando ? "is-closing" : ""}`} onMouseDown={(event) => { if (event.target === event.currentTarget) fecharLembrete(); }}>
            <section role="dialog" aria-modal="true" aria-labelledby="lembrete-check-title" className={`bottom-sheet-panel flex max-h-[94dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-[28px] border border-gray-100 bg-white font-sans shadow-[0_-12px_40px_rgba(0,0,0,0.12)] ${lembreteFechando ? "is-closing" : ""}`}>
              <BottomSheetHandle onClose={fecharLembrete} />
              <header className="flex items-start justify-between gap-4 border-b border-gray-100 px-5 py-4 sm:px-7">
                <div className="flex items-start gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gray-100 text-gray-800"><Clock3 size={19} /></span><div><p className="text-xs font-semibold uppercase tracking-wider text-gray-400">Lembretes</p><h2 id="lembrete-check-title" className="mt-1 text-xl font-semibold tracking-tight text-gray-950">Preparar lembrete de check</h2><p className="mt-1 text-sm text-gray-500">Escolha quem tem pendências e revise a mensagem antes de abrir o Gmail.</p></div></div>
                <button type="button" onClick={fecharLembrete} aria-label="Fechar" className="rounded-xl p-2 text-gray-500 transition hover:bg-gray-100"><X size={19}/></button>
              </header>
              <div className="space-y-4 overflow-y-auto p-5 pb-[max(24px,env(safe-area-inset-bottom))] sm:p-7">
                <textarea value={mensagemLembrete} onChange={(e) => setMensagemLembrete(e.target.value)} rows={3} className="w-full rounded-xl border border-gray-200 bg-white p-3 text-sm outline-none transition focus:border-gray-400 focus:ring-2 focus:ring-gray-100" aria-label="Mensagem de lembrete" />
                <div><p className="mb-2 text-xs font-semibold text-gray-600">Unidades <span className="font-normal text-gray-400">(nenhuma selecionada = todas)</span></p><div className="flex flex-wrap gap-2">{[...new Set(professoresPendentesEmail.flatMap((p) => p.unidadesPendentes || []))].sort((a,b) => a.localeCompare(b,"pt-BR")).map((unidade) => <label key={unidade} className={`flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${unidadesLembrete.includes(unidade) ? "border-gray-900 bg-gray-900 text-white" : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50"}`}><input type="checkbox" className="hidden" checked={unidadesLembrete.includes(unidade)} onChange={() => setUnidadesLembrete((atual) => atual.includes(unidade) ? atual.filter((u) => u !== unidade) : [...atual, unidade])}/>{unidade}</label>)}</div></div>
                <div className="max-h-48 space-y-1 overflow-y-auto rounded-xl bg-white p-2">
                  {carregandoPendentesEmail && <p className="p-3 text-center text-xs text-gray-500">Buscando pendências...</p>}
                  {!carregandoPendentesEmail && professoresPendentesEmail.filter((p) => !unidadesLembrete.length || p.unidadesPendentes.some((u) => unidadesLembrete.includes(u))).map((professor) => <label key={professor.id} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-amber-50"><input type="checkbox" checked={destinatariosLembrete.includes(professor.id)} onChange={() => setDestinatariosLembrete((atual) => atual.includes(professor.id) ? atual.filter((id) => id !== professor.id) : [...atual, professor.id])} className="accent-black"/><span className="min-w-0 flex-1 truncate">{professor.nome}</span><span className="text-gray-500">{professor.email || "Sem e-mail"}</span><span className="shrink-0 rounded-full bg-rose-50 px-2 py-1 font-bold text-rose-700">{professor.quantidadePendencias} pend.</span></label>)}
                  {!carregandoPendentesEmail && !professoresPendentesEmail.length && !resultadoLembrete && <p className="p-3 text-center text-xs text-gray-500">Nenhum professor com check pendente.</p>}
                </div>
                <p className="text-xs text-gray-500">O Gmail abrirá em uma nova guia com os destinatários em cópia oculta. Revise e confirme o envio por lá.</p>
                <div className="flex flex-wrap items-center justify-between gap-3"><p role="status" className="text-xs font-medium text-gray-600">{resultadoLembrete}</p><button type="button" disabled={!professoresSelecionadosLembrete.length || !mensagemLembrete.trim() || carregandoPendentesEmail} onClick={abrirRascunhoGmail} className="rounded-xl bg-gray-950 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-gray-800 disabled:opacity-50">{`Abrir Gmail (${professoresSelecionadosLembrete.length})`}</button></div>
              </div>
            </section>
          </div>, document.body
        )}

        {/* Lista de Usuários */}
        <UsersList
          carregando={carregando}
          users={usersPaginados}
          carregandoMais={carregandoMaisUsuarios}
          temMais={temMaisUsuarios}
          erroUsuarios={erroUsuarios}
          onRetryLoadMore={() => { setErroUsuarios(""); carregarMaisUsuarios(true); }}
          filtrosAtivos={filtrosAtivos}
          onLoadMore={() => carregarMaisUsuarios(true)}
          paginaAtual={paginaAtual}
          totalPaginas={totalPaginas}
          onPageChange={irParaPagina}
          inicioPagina={(paginaAtual - 1) * USUARIOS_POR_PAGINA}
          podeGerenciar={podeGerenciar}
          podeEditarPerfil={isAdminOrNucleo || ehDirecao}
          ehDirecao={ehDirecao}
          onOpenStatus={(usuario) => abrirModalComPerfilAtual(usuario, setModalStatus)}
          onOpenPermissions={isAdminOrNucleo ? (usuario) => abrirModalComPerfilAtual(usuario, setModalPermissoes) : undefined}
          onOpenHistory={(usuario) => abrirPerfilProfessor(usuario, "historico")}
          onOpenProfile={(usuario) => abrirPerfilProfessor(usuario, "editar")}
          onOpenSubjects={isAdminOrNucleo ? (usuario) => abrirModalComPerfilAtual(usuario, setModalMaterias) : undefined}
          onDelete={setDeleteUser}
          onUnlockLogin={isAdminOrNucleo ? desbloquearLogin : undefined}
          onToggleAccess={isAdminOrNucleo ? alterarBloqueioAcesso : undefined}
        />

      </div>

      {/* Modais */}
      {modalStatus && (
        <StatusModal
          user={modalStatus}
          ehRegional={ehRegional}
          perfilAtivo={perfilAtivo}
          unidadesEscopo={unidadesEscopo}
          todasTurmasDb={todasTurmasDb}
          todasUnidades={todasUnidades}
          processando={processando}
          onClose={() => setModalStatus(null)}
          onSave={confirmarMudancaStatus}
          onAddUnit={adicionarUnidade}
          anoLetivo={anoLetivo}
        />
      )}

      {modalPermissoes && isAdminOrNucleo && (
        <PermissionsModal
          user={modalPermissoes}
          processando={processando}
          onClose={() => setModalPermissoes(null)}
          onSave={confirmarCargos}
        />
      )}

      {modalMaterias && isAdminOrNucleo && <SubjectsModal user={modalMaterias} anoLetivo={anoLetivo} processando={processando} onClose={() => setModalMaterias(null)} onSave={confirmarMaterias}/>}

      {deleteUser && (
        <DeleteModal
          user={deleteUser}
          processando={processando}
          onClose={() => setDeleteUser(null)}
          onConfirm={confirmarExclusao}
        />
      )}

      {perfilProfessor && (
        <TeacherProfileModal
          user={perfilProfessor}
          perfilAtivo={perfilAtivo}
          unidadesEscopo={unidadesEscopo}
          podeAlterarCPF={["admin", "administrador", "nucleo", "diretor", "direcao", "coordenador"].includes(perfilAtivo)}
          podeEditarIdentidade={["admin", "administrador", "nucleo", "diretor", "direcao", "coordenador"].includes(perfilAtivo)}
          modo={perfilProfessorModo}
          onClose={() => setPerfilProfessor(null)}
          onCPFChanged={async (uid, cpf) => {
            setPerfilProfessor((atual) => atual ? { ...atual, cpf } : atual);
            await deleteCachedData(currentUser.uid, chaveCacheDetalheUsuario(uid));
          }}
          onIdentityChanged={async (uid, dados) => {
            const listaAtualizada = atualizarUsuarios((atuais) => atuais.map((item) => item.id === uid ? {
              ...item,
              nome: dados.nome,
              email: dados.email,
            } : item));
            await saveCachedData(currentUser.uid, chaveCacheUsers, listaAtualizada, metadadosCacheRef.current);
            await deleteCachedData(currentUser.uid, chaveCacheDetalheUsuario(uid));
            setPerfilProfessor((atual) => atual ? { ...atual, ...dados } : atual);
          }}
        />
      )}

      {isCadastroOpen && (
        <CadastrarUsuario
          onClose={() => setIsCadastroOpen(false)}
          onSuccess={() => setIsCadastroOpen(false)}
          perfilAtivo={perfilAtivo}
          unidadesEscopo={unidadesEscopo}
        />
      )}
      <ChatModal aberto={chat.aberto} onClose={chat.fechar} />
    </div>
  );
}