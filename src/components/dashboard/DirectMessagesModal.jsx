import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { addDoc, arrayRemove, arrayUnion, collection, doc, documentId, getDoc, getDocs, increment, limit, onSnapshot, orderBy, query, runTransaction, serverTimestamp, setDoc, startAfter, updateDoc, where, writeBatch } from "firebase/firestore";
import { ArrowLeft, MessageCircle, Send, X, Plus, Search } from "lucide-react";
import { auth, db } from "../../services/firebase";
import { getCachedData, saveCachedData } from "../../services/cache/cacheService";
import { deleteCacheRecord, listCache } from "../../services/cache/cacheDB";
import { subscribeCachedQuery } from "../../services/cache/cacheSync";
import { useCalendario } from "../../hooks/useCalendario";
import { obterDataAtual, obterLimiteDePendencias, dataLocalString } from "../../config/dataAtual";
import { parseTurmasPorUnidade } from "../../utils/turmas";
import { useBottomSheet } from "../../hooks/useBottomSheet";

function idDaConversa(a, b) {
  return [a, b].sort().join("__");
}

const normalizar = (v) => String(v || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
const CONTATOS_POR_PAGINA = 30;
const cargosDe = (u) => [...(Array.isArray(u?.cargos) ? u.cargos : []), u?.cargo].filter(Boolean).map(normalizar);
const dataDaMensagem = (valor) => valor?.toDate?.() || (valor instanceof Date ? valor : null);
const timestampMensagem = (valor) => dataDaMensagem(valor)?.getTime() || 0;
const horaDaMensagem = (valor) => {
  const data = dataDaMensagem(valor);
  return data && !Number.isNaN(data.getTime()) ? data.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "";
};

function contatosPermitidosParaGestor(perfis, uid, perfilAtivo, meuPerfil) {
  const cargo = normalizar(perfilAtivo);
  const listaUnidades = (valor) => (Array.isArray(valor) ? valor : String(valor || "").split(",")).map(normalizar).filter(Boolean);
  const minhasUnidades = new Set(cargo === "regional" ? listaUnidades(meuPerfil?.unidadesComando) : listaUnidades(meuPerfil?.unidade));
  return perfis.filter((perfil) => {
    if (perfil.id === uid) return false;
    const cargos = cargosDe(perfil);
    const unidadesContato = new Set(
      ["diretor", "direcao", "coordenador"].includes(cargo) && cargos.includes("regional")
        ? listaUnidades(perfil.unidadesComando)
        : listaUnidades(perfil.unidade)
    );
    const mesmaUnidade = [...minhasUnidades].some((unidade) => unidadesContato.has(unidade));
    if (["admin", "administrador", "nucleo"].includes(cargo)) return true;
    if (cargo === "professor") return !cargos.some((item) => ["admin", "administrador"].includes(item))
      && cargos.some((item) => ["diretor", "direcao", "coordenador"].includes(item))
      && mesmaUnidade;
    if (cargo === "regional") return !cargos.some((item) => ["admin", "administrador"].includes(item))
      && (cargos.includes("nucleo") || (mesmaUnidade && cargos.some((item) => ["diretor", "direcao", "coordenador"].includes(item))));
    if (["diretor", "direcao", "coordenador"].includes(cargo)) return !cargos.some((item) => ["admin", "administrador"].includes(item))
      && (cargos.includes("nucleo") || (mesmaUnidade && cargos.includes("regional")));
    return false;
  }).map((perfil) => ({
    id: perfil.id, nome: perfil.nome || perfil.email || "Pessoa", email: perfil.email || "",
    cargos: cargosDe(perfil), unidade: perfil.unidade || "", unidadesComando: perfil.unidadesComando || [],
    disciplinas: perfil.disciplinas || [], turmas: perfil.turmas || "", unidadesInativas: perfil.unidadesInativas || [],
    criadoEm: perfil.criadoEm || null, photoURL: perfil.photoURL || perfil.fotoURL || perfil.photoUrl || perfil.avatarURL || perfil.imagem || "",
  }));
}

function mapearPerfilDiretorio(id, data, ehGestorGlobal) {
  const criadoEm = data.criadoEm?.toDate?.() || (data.criadoEm instanceof Date ? data.criadoEm : new Date(data.criadoEm || 0));
  return {
    id,
    nome: data.nome || "Sem nome",
    email: data.email || "",
    cargos: Array.isArray(data.cargos) ? data.cargos : data.cargo ? [data.cargo] : ["professor"],
    cargo: data.cargo || "",
    unidade: data.unidade || "",
    unidadesComando: ehGestorGlobal
      ? (data.unidadesComando || [])
      : (data.cargo === "regional" || data.cargos?.includes("regional") ? data.unidades : []),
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

function Avatar({ pessoa, nome, tamanho = "h-10 w-10" }) {
  const [imagemQuebrou, setImagemQuebrou] = useState(false);
  const foto = pessoa?.photoURL || pessoa?.fotoURL || pessoa?.photoUrl || pessoa?.avatarURL || pessoa?.imagem || "";
  useEffect(() => setImagemQuebrou(false), [foto]);
  const iniciais = String(nome || pessoa?.nome || "?").trim().split(/\s+/).slice(0, 2).map((parte) => parte[0]).join("").toUpperCase();
  return <span className={`relative inline-flex ${tamanho} shrink-0 items-center justify-center overflow-hidden rounded-full bg-gray-100 text-xs font-semibold text-gray-700`} aria-hidden="true">{iniciais}{foto && !imagemQuebrou && <img src={foto} alt="" className="absolute inset-0 h-full w-full rounded-full object-cover" onError={() => setImagemQuebrou(true)} />}</span>;
}

export default function DirectMessagesModal({ user, perfilAtivo, initialContact, onClose }) {
  const { closing, close } = useBottomSheet(onClose);
  const [conversas, setConversas] = useState([]);
  const [conversaAtiva, setConversaAtiva] = useState(null);
  const [mensagens, setMensagens] = useState([]);
  const [carregandoAntigas, setCarregandoAntigas] = useState(false);
  const [temMensagensAntigas, setTemMensagensAntigas] = useState(false);
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState("");
  const [contatos, setContatos] = useState([]);
  const [carregandoContatos, setCarregandoContatos] = useState(false);
  const [temMaisContatos, setTemMaisContatos] = useState(true);
  const [menuNovo, setMenuNovo] = useState(false);
  const [modoNovo, setModoNovo] = useState(null);
  const [buscaContato, setBuscaContato] = useState("");
  const [buscaConversas, setBuscaConversas] = useState("");
  const [selecionadosLembrete, setSelecionadosLembrete] = useState([]);
  const [textoLembrete, setTextoLembrete] = useState("Olá! Este é um lembrete para realizar o check das suas aulas pendentes.");
  const [checksPendentes, setChecksPendentes] = useState([]);
  const [checksCacheScope, setChecksCacheScope] = useState("");
  const [unidadesAlerta, setUnidadesAlerta] = useState([]);
  const enviandoLembretes = false;
  const { calendarios } = useCalendario();
  const mensagensRef = useRef([]);
  const conversaAtivaRef = useRef(null);
  const cacheMensagensMetaRef = useRef({});
  const marcandoLidasRef = useRef(new Set());
  const scrollMensagensRef = useRef(null);
  const carregandoAntigasRef = useRef(false);
  const contatosRef = useRef([]);
  const metadataContatosRef = useRef({});
  const carregandoContatosRef = useRef(false);
  const sentinelaContatosRef = useRef(null);
  const selecionadosGrupo = selecionadosLembrete;
  const setSelecionadosGrupo = setSelecionadosLembrete;
  const textoGrupo = textoLembrete;
  const setTextoGrupo = setTextoLembrete;
  const criarGrupoLembrete = enviarLembretesPrivados;
  conversaAtivaRef.current = conversaAtiva?.id || null;

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return undefined;
    const responderConversaAtiva = (event) => {
      if (event.data?.type !== "QUERY_ACTIVE_DIRECT_CHAT" || !event.ports?.[0]) return;
      const appVisivel = document.visibilityState === "visible" && document.hasFocus();
      event.ports[0].postMessage({ chatId: appVisivel ? conversaAtivaRef.current : null });
    };

    navigator.serviceWorker.addEventListener("message", responderConversaAtiva);
    return () => navigator.serviceWorker.removeEventListener("message", responderConversaAtiva);
  }, []);
  const cargoAtual = normalizar(perfilAtivo);
  const ehAdmin = ["admin", "administrador"].includes(cargoAtual);
  const podeEnviar = true;
  const contatosPorId = useMemo(() => new Map(contatos.map((contato) => [contato.id, contato])), [contatos]);

  useEffect(() => {
    if (!podeEnviar || !user?.uid) return;
    let ativo = true;
    const ehGestorGlobal = ["admin", "administrador", "nucleo"].includes(cargoAtual);
    const collectionKey = ehGestorGlobal ? "users:directory" : "contacts:direct";
    const indexKey = ehGestorGlobal ? "users" : "contacts";
    const source = collection(db, ehGestorGlobal ? "users" : "direct_contacts");
    contatosRef.current = [];
    metadataContatosRef.current = {};
    setContatos([]);
    setTemMaisContatos(true);
    const publicarContatos = (perfis) => {
      contatosRef.current = perfis;
      const meuPerfil = user;
      setContatos(contatosPermitidosParaGestor(perfis, user.uid, cargoAtual, meuPerfil));
    };
    async function carregarContatos() {
      try {
        const [cached, index, meuPerfilSnap] = await Promise.all([
          getCachedData(user.uid, collectionKey),
          getDoc(doc(db, "_sync_indexes", indexKey)),
          getDoc(doc(db, "users", user.uid)),
        ]);
        if (!ativo) return;
        metadataContatosRef.current = cached?.metadata || {};
        const meuPerfil = meuPerfilSnap.exists() ? meuPerfilSnap.data() : user;
        if (cached) {
          let perfis = cached.data;
          let revision = Number(metadataContatosRef.current.revision || 0);
          const revisionAtual = Math.max(
            Number(metadataContatosRef.current.revision || 0),
            Number(index.data()?.revision || 0)
          );
          while (revision < revisionAtual) {
            const changes = await getDocs(query(
              collection(db, "_sync_changes", indexKey, "items"),
              where("revision", ">", revision),
              where("revision", "<=", revisionAtual),
              orderBy("revision", "asc"),
              limit(50)
            ));
            if (changes.empty) break;
            const atualizados = await Promise.all(changes.docs.map(async (change) => {
              const { entityId, revision: changeRevision } = change.data();
              const perfil = await getDoc(doc(source, entityId));
              return {
                id: entityId,
                perfil: perfil.exists() ? mapearPerfilDiretorio(perfil.id, perfil.data(), ehGestorGlobal) : null,
                revision: changeRevision,
              };
            }));
            const porId = new Map(perfis.map((perfil) => [perfil.id, perfil]));
            atualizados.forEach(({ id, perfil }) => perfil ? porId.set(id, perfil) : porId.delete(id));
            perfis = [...porId.values()];
            revision = Number(changes.docs[changes.docs.length - 1].data().revision);
          }
          metadataContatosRef.current = {
            ...metadataContatosRef.current,
            revision: revisionAtual,
            ...(index.data()?.updatedAt ? { databaseUpdatedAt: index.data().updatedAt } : {}),
          };
          contatosRef.current = perfis;
          publicarContatos(perfis);
          if (revision !== Number(cached.metadata?.revision || 0)) {
            await saveCachedData(user.uid, collectionKey, perfis, metadataContatosRef.current);
          }
        } else {
          metadataContatosRef.current = {
            revision: Number(index.data()?.revision || 0),
            databaseUpdatedAt: index.data()?.updatedAt || null,
          };
          await carregarMaisContatos(true, source, collectionKey, ehGestorGlobal, user.uid, cargoAtual, meuPerfil);
        }
        if (meuPerfil) setContatos(contatosPermitidosParaGestor(contatosRef.current, user.uid, cargoAtual, meuPerfil));
        setTemMaisContatos(metadataContatosRef.current.hasMore !== false);
        setErro("");
      } catch (error) {
        console.error("Erro ao carregar contatos autorizados do Firestore:", error);
        if (ativo) {
          setContatos([]);
          setErro("Não foi possível carregar os contatos. Confira as regras do Firestore e tente novamente.");
        }
      }
    }
    carregarContatos();
    return () => { ativo = false; };
  }, [user?.uid, cargoAtual]);

  async function carregarMaisContatos(primeiraPagina = false, source = null, collectionKey = null, ehGestorGlobalOverride = null, uid = user?.uid, cargo = cargoAtual, meuPerfil = user) {
    if (!uid || carregandoContatosRef.current || (!primeiraPagina && !temMaisContatos)) return;
    const ehGestorGlobal = ehGestorGlobalOverride === null
      ? ["admin", "administrador", "nucleo"].includes(cargo)
      : ehGestorGlobalOverride;
    const colecao = source || collection(db, ehGestorGlobal ? "users" : "direct_contacts");
    const chaveCacheContatos = collectionKey || (ehGestorGlobal ? "users:directory" : "contacts:direct");
    carregandoContatosRef.current = true;
    setCarregandoContatos(true);
    try {
      const cursor = primeiraPagina ? null : metadataContatosRef.current.lastDocumentId;
      const snapshot = await getDocs(query(colecao, orderBy(documentId()), ...(cursor ? [startAfter(cursor)] : []), limit(CONTATOS_POR_PAGINA)));
      const porId = new Map(contatosRef.current.map((perfil) => [perfil.id, perfil]));
      snapshot.docs.forEach((item) => porId.set(item.id, mapearPerfilDiretorio(item.id, item.data(), ehGestorGlobal)));
      const perfis = [...porId.values()];
      contatosRef.current = perfis;
      setContatos(contatosPermitidosParaGestor(perfis, uid, cargo, meuPerfil));
      const ultimoId = snapshot.docs[snapshot.docs.length - 1]?.id || cursor || null;
      metadataContatosRef.current = {
        ...metadataContatosRef.current,
        lastDocumentId: ultimoId,
        hasMore: snapshot.size === CONTATOS_POR_PAGINA,
      };
      setTemMaisContatos(metadataContatosRef.current.hasMore);
      await saveCachedData(uid, chaveCacheContatos, perfis, metadataContatosRef.current);
    } catch (error) {
      console.error("Erro ao carregar a próxima página de contatos:", error);
      setErro("Não foi possível carregar mais contatos.");
    } finally {
      carregandoContatosRef.current = false;
      setCarregandoContatos(false);
    }
  }

  useEffect(() => {
    const sentinela = sentinelaContatosRef.current;
    if (!sentinela || typeof IntersectionObserver === "undefined") return undefined;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && !buscaContato.trim()) carregarMaisContatos();
    }, { rootMargin: "200px" });
    observer.observe(sentinela);
    return () => observer.disconnect();
  }, [buscaContato, carregandoContatos, temMaisContatos, contatos.length]);

  useEffect(() => {
    if (!ehAdmin && cargoAtual !== "nucleo") return undefined;
    let ativo = true;
    let recebeuSnapshot = false;
    const chaveChecks = `checks:gestao:${cargoAtual}`;
    const escopo = `${user?.uid}:${chaveChecks}`;
    const stop = subscribeCachedQuery(user.uid, chaveChecks, collection(db, "checks"), (snapshot) => snapshot.docs.map((item) => ({ id: item.id, ...item.data() })), (lista) => {
      recebeuSnapshot = true;
      if (ativo) { setChecksPendentes(lista); setChecksCacheScope(escopo); }
    }, (error) => {
      console.error("Falha ao sincronizar Checks para avisos:", error);
      if (ativo) setErro("Falha ao carregar checks para avisos de pendências.");
    });
    getCachedData(user.uid, chaveChecks).then((record) => {
      if (ativo && !recebeuSnapshot && record) { setChecksPendentes(record.data); setChecksCacheScope(escopo); }
    }).catch(() => {});
    return () => { ativo = false; stop(); };
  }, [ehAdmin, cargoAtual, user?.uid]);

  const checksAutorizados = checksCacheScope === `${user?.uid}:checks:gestao:${cargoAtual}` ? checksPendentes : [];

  const professoresPendentes = useMemo(() => {
    if ((!ehAdmin && cargoAtual !== "nucleo") || !calendarios.length) return [];
    const calendario = calendarios[0];
    if (!calendario?.inicio || !calendario?.fim) return [];
    const hoje = obterDataAtual();
    const limite = obterLimiteDePendencias(hoje);
    const inicio = new Date(`${String(calendario.inicio).slice(0, 10)}T12:00:00`);
    const fim = new Date(`${String(calendario.fim).slice(0, 10)}T12:00:00`);
    if (Number.isNaN(inicio.getTime()) || Number.isNaN(fim.getTime())) return [];
    const usuarios = contatos.filter((pessoa) => cargosDe(pessoa).includes("professor") && (pessoa.disciplinas || []).length > 0);
    const excecoes = Array.isArray(calendario.excecoes) ? calendario.excecoes : [];
    return usuarios.map((professor) => {
      const unidades = [...new Set([
        ...String(professor.unidade || "").split(",").map((item) => item.trim()).filter(Boolean),
        ...Object.keys(parseTurmasPorUnidade(professor.turmas || {})),
      ])].filter((unidade) => !(professor.unidadesInativas || []).some((inativa) => normalizar(inativa) === normalizar(unidade)));
      const criadoEm = professor.criadoEm?.toDate?.() || new Date(professor.criadoEm || 0);
      const cadastro = Number.isNaN(criadoEm.getTime()) ? "1970-01-01" : dataLocalString(criadoEm);
      let quantidade = 0;
      const data = new Date(inicio);
      while (data <= fim) {
        const dia = dataLocalString(data);
        if (dia >= cadastro && dia <= limite && data.getDay() !== 0 && data.getDay() !== 6) {
          for (const unidade of unidades) {
            const temCheck = checksAutorizados.some((check) => {
              const status = normalizar(check.status);
              const tipo = normalizar(check.tipo);
              const ehValido = status === "pendente" || status === "justificado" || tipo === "justificativa" || ["concluido", "concluida", "realizado", "realizada", "feito", "feita"].includes(status);
              if (!ehValido || (tipo === "justificativa" && check.decisaoJustificativa !== "aprovada") || !check.dataReal || check.dataReal !== dia || normalizar(check.unidade) !== normalizar(unidade)) return false;
              return check.professorUid ? check.professorUid === professor.id : normalizar(check.professorEmail) === normalizar(professor.email);
            });
            const ehExcecao = excecoes.some((excecao) => {
              const de = String(excecao.dataInicio || "").slice(0, 10);
              const ate = String(excecao.dataFim || excecao.dataInicio || "").slice(0, 10);
              return dia >= de && dia <= ate && (!excecao.unidade || normalizar(excecao.unidade) === normalizar(unidade));
            });
            if (!temCheck && !ehExcecao) quantidade++;
          }
        }
        data.setDate(data.getDate() + 1);
      }
      return { ...professor, unidadesPendentes: unidades, quantidadePendencias: quantidade };
    }).filter((professor) => professor.quantidadePendencias > 0).sort((a, b) => b.quantidadePendencias - a.quantidadePendencias || String(a.nome).localeCompare(String(b.nome), "pt-BR"));
  }, [ehAdmin, cargoAtual, contatos, calendarios, checksPendentes]);

  const unidadesDisponiveisAlerta = useMemo(() => [...new Set(professoresPendentes.flatMap((p) => p.unidadesPendentes || []))].sort((a, b) => a.localeCompare(b, "pt-BR")), [professoresPendentes]);
  const professoresAlertaFiltrados = useMemo(() => !unidadesAlerta.length ? professoresPendentes : professoresPendentes.filter((p) => (p.unidadesPendentes || []).some((u) => unidadesAlerta.includes(u))), [professoresPendentes, unidadesAlerta]);

  useEffect(() => {
    setSelecionadosLembrete(professoresPendentes.map((professor) => professor.id));
  }, [professoresPendentes]);

  useEffect(() => {
    if (!user?.uid) return undefined;
    return onSnapshot(
      query(collection(db, "direct_chats"), where("participants", "array-contains", user.uid)),
      (snapshot) => {
        const lista = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }))
          .sort((a, b) => (b.updatedAt?.toMillis?.() || 0) - (a.updatedAt?.toMillis?.() || 0));
        setConversas(lista);
        const idsAtivos = new Set(lista.map((item) => item.id));
        listCache(user.uid).then((registros) => Promise.all(
          registros.filter((registro) => registro.collectionKey.startsWith("messages:")
            && !idsAtivos.has(registro.collectionKey.slice("messages:".length)))
            .map((registro) => deleteCacheRecord(registro.key))
        )).catch((error) => console.error("Erro ao limpar cache de conversas removidas:", error));
      },
      () => setErro("N\u00e3o foi poss\u00edvel carregar suas conversas.")
    );
  }, [user?.uid]);

  const abrirContato = useCallback(async (contato) => {
    if (!contatos.some((item) => item.id === contato?.id) || !user?.uid || !contato?.id || contato.id === user.uid) return;
    const id = idDaConversa(user.uid, contato.id);
    try {
      await setDoc(doc(db, "direct_chats", id), {
        participants: [user.uid, contato.id].sort(),
        names: { [user.uid]: user.nome || user.email || "Voc\u00ea", [contato.id]: contato.nome || contato.email || "Pessoa" },
        updatedAt: serverTimestamp(),
        hiddenFor: arrayRemove(user.uid),
      }, { merge: true });
      setConversaAtiva({ id, otherUid: contato.id, otherName: contato.nome || contato.email || "Pessoa" });
      setErro("");
    } catch (error) {
      console.error("Erro ao abrir conversa direta:", error);
      setErro("N\u00e3o foi poss\u00edvel abrir esta conversa.");
    }
  }, [user?.uid, user?.nome, user?.email, contatos]);

  useEffect(() => {
    if (initialContact?.id) abrirContato(initialContact);
  }, [initialContact?.id, initialContact?.nome, initialContact?.email, abrirContato]);

  useEffect(() => {
    if (!conversaAtiva?.id) {
      mensagensRef.current = [];
      cacheMensagensMetaRef.current = {};
      setMensagens([]);
      setTemMensagensAntigas(false);
      return undefined;
    }
    let active = true;
    let stopMessages = () => {};
    mensagensRef.current = [];
    cacheMensagensMetaRef.current = {};
    setMensagens([]);
    const cacheKey = `messages:${conversaAtiva.id}`;
    const mensagensRefPath = collection(db, "direct_chats", conversaAtiva.id, "messages");
    const publicarMensagens = (lista, rolarAoFinal = false) => {
      mensagensRef.current = lista;
      setMensagens(lista);
      if (rolarAoFinal) {
        requestAnimationFrame(() => {
          if (scrollMensagensRef.current) scrollMensagensRef.current.scrollTop = scrollMensagensRef.current.scrollHeight;
        });
      }
    };
    async function iniciarMensagens() {
      try {
        const cached = await getCachedData(user.uid, cacheKey);
        if (!active) return;
        if (cached) {
          cacheMensagensMetaRef.current = cached.metadata || {};
          publicarMensagens(cached.data, true);
          setTemMensagensAntigas(cached.metadata?.hasOlder === true);
        } else {
          const recentes = await getDocs(query(mensagensRefPath, orderBy("createdAt", "desc"), limit(30)));
          if (!active) return;
          const lista = recentes.docs.map((item) => ({ id: item.id, ...item.data() })).reverse();
          publicarMensagens(lista, true);
          const oldest = lista[0]?.createdAt || null;
          const latest = lista[lista.length - 1]?.createdAt || null;
          cacheMensagensMetaRef.current = { oldestCreatedAt: oldest, latestCreatedAt: latest, hasOlder: recentes.size === 30 };
          setTemMensagensAntigas(recentes.size === 30);
          await saveCachedData(user.uid, cacheKey, lista, cacheMensagensMetaRef.current);
        }
        if (cached && !mensagensRef.current.length) {
          const recentes = await getDocs(query(mensagensRefPath, orderBy("createdAt", "desc"), limit(30)));
          if (!active) return;
          const lista = recentes.docs.map((item) => ({ id: item.id, ...item.data() })).reverse();
          publicarMensagens(lista, true);
          cacheMensagensMetaRef.current = {
            oldestCreatedAt: lista[0]?.createdAt || null,
            latestCreatedAt: lista[lista.length - 1]?.createdAt || null,
            hasOlder: recentes.size === 30,
          };
          setTemMensagensAntigas(recentes.size === 30);
          await saveCachedData(user.uid, cacheKey, lista, cacheMensagensMetaRef.current);
        }
        const latest = cacheMensagensMetaRef.current.latestCreatedAt || mensagensRef.current[mensagensRef.current.length - 1]?.createdAt;
        const novasQuery = latest
          ? query(mensagensRefPath, where("createdAt", ">", latest), orderBy("createdAt", "asc"))
          : query(mensagensRefPath, orderBy("createdAt", "asc"));
        stopMessages = onSnapshot(novasQuery, (snapshot) => {
          if (!active || snapshot.empty) return;
          const porId = new Map(mensagensRef.current.map((item) => [item.id, item]));
          snapshot.docs.forEach((item) => porId.set(item.id, { id: item.id, ...item.data() }));
          const lista = [...porId.values()].sort((a, b) => timestampMensagem(a.createdAt) - timestampMensagem(b.createdAt));
          const container = scrollMensagensRef.current;
          const estavaNoFinal = container && container.scrollHeight - container.scrollTop - container.clientHeight < 60;
          publicarMensagens(lista, estavaNoFinal);
          cacheMensagensMetaRef.current = {
            ...cacheMensagensMetaRef.current,
            oldestCreatedAt: lista[0]?.createdAt || null,
            latestCreatedAt: lista[lista.length - 1]?.createdAt || null,
          };
          saveCachedData(user.uid, cacheKey, lista, cacheMensagensMetaRef.current)
            .catch((error) => console.error("Erro ao atualizar cache de mensagens:", error));
        }, (error) => {
          console.error("Erro ao sincronizar mensagens novas:", error);
          if (active) setErro("N\u00e3o foi poss\u00edvel carregar as mensagens.");
        });
      } catch (error) {
        console.error("Erro ao carregar mensagens do cache ou Firestore:", error);
        if (active) setErro("N\u00e3o foi poss\u00edvel carregar as mensagens.");
      }
    }
    iniciarMensagens();
    return () => { active = false; stopMessages(); };
  }, [conversaAtiva?.id, user?.uid]);

  async function carregarMensagensAntigas() {
    if (!conversaAtiva?.id || !user?.uid || carregandoAntigasRef.current || !temMensagensAntigas) return;
    const oldest = cacheMensagensMetaRef.current.oldestCreatedAt || mensagensRef.current[0]?.createdAt;
    if (!oldest) return;
    carregandoAntigasRef.current = true;
    setCarregandoAntigas(true);
    const container = scrollMensagensRef.current;
    const alturaAnterior = container?.scrollHeight || 0;
    const topoAnterior = container?.scrollTop || 0;
    try {
      const snapshot = await getDocs(query(
        collection(db, "direct_chats", conversaAtiva.id, "messages"),
        where("createdAt", "<", oldest),
        orderBy("createdAt", "desc"),
        limit(30)
      ));
      const anteriores = snapshot.docs.map((item) => ({ id: item.id, ...item.data() })).reverse();
      const porId = new Map(anteriores.map((item) => [item.id, item]));
      mensagensRef.current.forEach((item) => porId.set(item.id, item));
      const lista = [...porId.values()].sort((a, b) => timestampMensagem(a.createdAt) - timestampMensagem(b.createdAt));
      mensagensRef.current = lista;
      setMensagens(lista);
      cacheMensagensMetaRef.current = {
        ...cacheMensagensMetaRef.current,
        oldestCreatedAt: lista[0]?.createdAt || null,
        hasOlder: snapshot.size === 30,
      };
      setTemMensagensAntigas(snapshot.size === 30);
      await saveCachedData(user.uid, `messages:${conversaAtiva.id}`, lista, cacheMensagensMetaRef.current);
      requestAnimationFrame(() => {
        if (container) container.scrollTop = container.scrollHeight - alturaAnterior + topoAnterior;
      });
    } catch (error) {
      console.error("Erro ao carregar mensagens anteriores:", error);
      setErro("N\u00e3o foi poss\u00edvel carregar mensagens anteriores.");
    } finally {
      carregandoAntigasRef.current = false;
      setCarregandoAntigas(false);
    }
  }

  const listaConversas = useMemo(() => conversas.map((conversa) => {
    if (conversa.isReminder) {
      const otherUid = conversa.participants?.find((uid) => uid !== user?.uid);
      return { ...conversa, otherUid, otherName: "Alerta de aulas pendentes" };
    }
    if (conversa.isReminderGroup) return { ...conversa, otherUid: null, otherName: conversa.title || "Alerta de aulas pendentes" };
    const otherUid = conversa.participants?.find((uid) => uid !== user?.uid);
    return { ...conversa, otherUid, otherName: conversa.names?.[otherUid] || "Conversa direta" };
  }).filter((conversa) => !(conversa.hiddenFor || []).includes(user?.uid) && (conversa.isReminder || conversa.isReminderGroup || contatos.some((contato) => contato.id === conversa.otherUid))), [conversas, user?.uid, contatos]);
  const conversasFiltradas = useMemo(() => listaConversas.filter((conversa) => normalizar(`${conversa.otherName} ${conversa.lastMessage || ""}`).includes(normalizar(buscaConversas))), [listaConversas, buscaConversas]);

  useEffect(() => {
    if (!initialContact?.chatId || conversaAtiva?.id === initialContact.chatId) return;
    const conversa = listaConversas.find((item) => item.id === initialContact.chatId);
    if (conversa) setConversaAtiva(conversa);
  }, [initialContact?.chatId, conversaAtiva?.id, listaConversas]);

  const mensagensNaoLidasAtivas = Number(
    conversas.find((item) => item.id === conversaAtiva?.id)?.unreadCounts?.[user?.uid] || 0
  );

  useEffect(() => {
    if (!user?.uid || !conversaAtiva?.id || mensagensNaoLidasAtivas <= 0) return;
    const chatId = conversaAtiva.id;
    if (marcandoLidasRef.current.has(chatId)) return;
    marcandoLidasRef.current.add(chatId);

    (async () => {
      let quantidadeNaoLida = mensagensNaoLidasAtivas;
      while (quantidadeNaoLida > 0) {
        await updateDoc(doc(db, "direct_chats", chatId), {
          [`unreadCounts.${user.uid}`]: 0,
        });

        const notificacoes = await getDocs(query(
          collection(db, "users", user.uid, "notifications"),
          where("sourceId", "==", chatId)
        ));
        const naoLidas = notificacoes.docs.filter((item) =>
          item.data().type === "direct_message" && !item.data().readAt
        );
        for (let inicio = 0; inicio < naoLidas.length; inicio += 450) {
          const batch = writeBatch(db);
          naoLidas.slice(inicio, inicio + 450).forEach((item) => {
            batch.update(item.ref, { readAt: serverTimestamp() });
          });
          await batch.commit();
        }

        const chatAtual = await getDoc(doc(db, "direct_chats", chatId));
        quantidadeNaoLida = Number(chatAtual.data()?.unreadCounts?.[user.uid] || 0);
      }
    })().catch((error) => {
      console.error("Erro ao marcar mensagens diretas como lidas:", error);
      setErro("Não foi possível marcar as mensagens como lidas.");
    }).finally(() => {
      marcandoLidasRef.current.delete(chatId);
    });
  }, [conversaAtiva?.id, mensagensNaoLidasAtivas, user?.uid]);

  async function removerConversa(conversa, event) {
    event?.stopPropagation();
    if (!user?.uid || !conversa?.id) return;
    try {
      await updateDoc(doc(db, "direct_chats", conversa.id), { hiddenFor: arrayUnion(user.uid) });
      if (conversaAtiva?.id === conversa.id) setConversaAtiva(null);
      setErro("");
    } catch (error) {
      console.error("Erro ao remover conversa direta:", error);
      setErro("N\u00e3o foi poss\u00edvel remover esta conversa.");
    }
  }

  function enviarLembretesPrivados() {
    if (!ehAdmin && cargoAtual !== "nucleo") return;
    setModoNovo(null);
    setMenuNovo(false);
    setErro("O envio em lote depende de Cloud Functions, indisponiveis no plano Spark.");
  }

  async function enviar(event) {
    event.preventDefault();
    const mensagem = texto.trim();
    if (!mensagem || mensagem.length > 2000 || !conversaAtiva || !user?.uid || (!conversaAtiva.isReminderGroup && !contatos.some((contato) => contato.id === conversaAtiva.otherUid))) return;
    setTexto("");
    let mensagemEnviada = false;
    try {
      const chatRef = doc(db, "direct_chats", conversaAtiva.id);
      const mensagemRef = doc(collection(db, "direct_chats", conversaAtiva.id, "messages"));
      const senderName = user.nome || user.email || "Usuário";
      let mensagemId = mensagemRef.id;
      if (conversaAtiva.isReminderGroup) {
        const mensagemGrupoRef = await addDoc(collection(db, "direct_chats", conversaAtiva.id, "messages"), {
          senderUid: user.uid,
          senderName,
          text: mensagem,
          createdAt: serverTimestamp(),
        });
        mensagemId = mensagemGrupoRef.id;
        mensagemEnviada = true;
      } else {
        await runTransaction(db, async (transaction) => {
          const chatSnapshot = await transaction.get(chatRef);
          if (!chatSnapshot.exists()) throw new Error("Conversa não encontrada.");
          const participants = chatSnapshot.data().participants;
          if (!Array.isArray(participants) || participants.length !== 2 || !participants.includes(user.uid)) {
            throw new Error("Você não participa desta conversa.");
          }
          const recipientUid = participants.find((participantUid) => participantUid !== user.uid);
          if (!recipientUid) throw new Error("Destinatário da conversa não encontrado.");

          transaction.set(mensagemRef, {
            senderUid: user.uid,
            senderName,
            text: mensagem,
            createdAt: serverTimestamp(),
          });
          transaction.update(chatRef, {
            lastMessage: mensagem,
            lastMessageId: mensagemRef.id,
            updatedAt: serverTimestamp(),
            [`unreadCounts.${recipientUid}`]: increment(1),
          });
          transaction.set(doc(db, "users", recipientUid, "notifications", mensagemRef.id), {
            type: "direct_message",
            title: "Nova mensagem",
            message: `Você recebeu uma nova mensagem de ${senderName}.`,
            actorUid: user.uid,
            actorName: senderName,
            checkId: null,
            sourceId: conversaAtiva.id,
            sourceItemId: mensagemRef.id,
            createdAt: serverTimestamp(),
            readAt: null,
          });
        });
      }
      mensagemEnviada = true;
      const mensagemLocal = {
        id: mensagemId,
        senderUid: user.uid,
        senderName,
        text: mensagem,
        createdAt: new Date(),
      };
      const listaAtualizada = [...mensagensRef.current.filter((item) => item.id !== mensagemId), mensagemLocal];
      mensagensRef.current = listaAtualizada;
      setMensagens(listaAtualizada);
      requestAnimationFrame(() => {
        if (scrollMensagensRef.current) scrollMensagensRef.current.scrollTop = scrollMensagensRef.current.scrollHeight;
      });

      if (conversaAtiva.isReminderGroup) {
        try {
          await updateDoc(chatRef, {
            lastMessage: mensagem,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          console.error("Mensagem enviada, mas não foi possível atualizar a conversa:", error);
          setErro("Mensagem enviada, mas não foi possível atualizar a conversa.");
          return;
        }
      } else {
        try {
          const firebaseUser = auth.currentUser;
          if (!firebaseUser || firebaseUser.uid !== user.uid) {
            throw new Error("Sessão Firebase não encontrada.");
          }
          const idToken = await firebaseUser.getIdToken();
          const response = await fetch("/api/notify-direct-message", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${idToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              chatId: conversaAtiva.id,
              messageId: mensagemId,
            }),
          });
          const responseData = await response.json().catch(() => null);
          if (!response.ok) {
            throw new Error(responseData?.message || `Falha HTTP ${response.status}.`);
          }
        } catch (error) {
          console.error("Mensagem enviada, mas não foi possível enviar o push:", error);
        }
      }
      setErro("");
    } catch (error) {
      console.error("Erro ao enviar mensagem direta:", error);
      if (!mensagemEnviada) {
        setTexto(mensagem);
        setErro("Não foi possível enviar a mensagem.");
      }
    }
  }

  if (!podeEnviar || typeof document === "undefined") return null;
  return createPortal(
    <div className={`fixed inset-0 z-[1000000] flex h-[100dvh] w-screen bg-white transition-opacity duration-200 ${closing ? "opacity-0" : "opacity-100"}`} onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
      <section role="dialog" aria-modal="true" aria-label="Mensagens" onClick={(event) => event.stopPropagation()} className="relative flex h-full w-full flex-col overflow-hidden bg-white lg:flex-row">
        {(menuNovo || modoNovo) && (
          <button type="button" onClick={close} aria-label="Fechar directs" className="absolute right-4 top-4 z-20 rounded-lg p-2 text-gray-500 transition hover:bg-gray-100 lg:hidden">
            <X size={18} />
          </button>
        )}
        <aside className={`${conversaAtiva || menuNovo || modoNovo ? "hidden lg:flex" : "flex"} min-h-0 w-full flex-1 flex-col border-b border-gray-200 bg-[oklch(98.26%_0_0)] lg:w-[340px] lg:flex-none lg:border-b-0 lg:border-r`}>
          <header className="flex items-center justify-between px-5 pb-4 pt-5">
            <h2 className="text-lg font-bold tracking-tight text-gray-950">Mensagens <span className="ml-1 text-sm font-medium text-gray-400">{listaConversas.length || ""}</span></h2>
            <div className="flex items-center gap-1"><button type="button" onClick={() => setMenuNovo((aberto) => !aberto)} aria-label="Iniciar conversa ou enviar pendências" title="Iniciar conversa ou enviar pendências" className="flex h-9 items-center gap-2 rounded-lg bg-black px-3 text-sm font-semibold text-white transition hover:bg-gray-800"><Plus size={17} /> Novo</button><button type="button" onClick={close} aria-label="Fechar directs" className="ml-1 rounded-lg p-2 text-gray-500 transition hover:bg-gray-200/70"><X size={18} /></button></div>
          </header>
          <div className="px-4 pb-3"><label className="relative block"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"/><input value={buscaConversas} onChange={(e) => setBuscaConversas(e.target.value)} placeholder="Buscar mensagens" aria-label="Buscar conversas" className="w-full rounded-lg border border-gray-200 bg-white py-2.5 pl-9 pr-3 text-sm text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-gray-400"/></label></div>
          {erro && <p role="alert" className="px-4 pt-2 text-xs font-semibold text-rose-600">{erro}</p>}
          <div className="flex-1 overflow-y-auto px-2 pb-3">
            {conversasFiltradas.map((conversa) => (
              <div key={conversa.id} className={`group flex items-center gap-1 rounded-xl px-2 transition ${conversaAtiva?.id === conversa.id ? "bg-white shadow-sm" : "hover:bg-white/70"}`}>
                <button type="button" onClick={() => setConversaAtiva(conversa)} className="flex min-w-0 flex-1 items-center gap-3 py-3 text-left">
                  <Avatar pessoa={contatosPorId.get(conversa.otherUid)} nome={conversa.otherName}/>
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-gray-900">{conversa.otherName}</span><span className={`mt-1 block truncate text-xs ${Number(conversa.unreadCounts?.[user?.uid] || 0) > 0 ? "font-semibold text-gray-900" : "text-gray-500"}`}>{conversa.lastMessage || "Comece a conversa"}</span></span>
                  <span className="flex shrink-0 flex-col items-end gap-1 self-start pt-1">
                    <span className="text-[10px] text-gray-400">{horaDaMensagem(conversa.updatedAt)}</span>
                    {Number(conversa.unreadCounts?.[user?.uid] || 0) > 0 && (
                      <span aria-label={`${conversa.unreadCounts[user.uid]} mensagens não lidas`} className="min-w-5 rounded-full bg-pensi-yellow px-1.5 py-0.5 text-center text-[10px] font-bold leading-4 text-gray-900">
                        {conversa.unreadCounts[user.uid] > 99 ? "99+" : conversa.unreadCounts[user.uid]}
                      </span>
                    )}
                  </span>
                </button>
                <button type="button" onClick={(event) => removerConversa(conversa, event)} title="Ocultar conversa" aria-label={`Ocultar conversa com ${conversa.otherName}`} className="rounded-full p-2 text-gray-400 hover:bg-gray-200/70 hover:text-gray-700"><X size={16}/></button>
              </div>
            ))}
            {!conversasFiltradas.length && <p className="px-4 py-8 text-center text-sm text-gray-500">{buscaConversas ? "Nenhuma conversa encontrada." : "Suas conversas diretas aparecerão aqui."}</p>}
          </div>
        </aside>
        <div className={`${conversaAtiva || menuNovo || modoNovo ? "flex" : "hidden lg:flex"} min-h-0 min-w-0 flex-1 flex-col`}>
          {menuNovo ? <div className="m-auto w-full max-w-2xl p-6 sm:p-10"><button type="button" onClick={() => setMenuNovo(false)} className="mb-8 flex items-center gap-2 text-sm font-medium text-gray-500 transition hover:text-gray-900"><ArrowLeft size={17}/> Voltar às mensagens</button><p className="text-xs font-semibold uppercase tracking-[0.14em] text-gray-500">Mensagens</p><h3 className="mt-2 text-2xl font-semibold tracking-tight text-gray-950">O que você gostaria de fazer?</h3><p className="mt-2 text-sm text-gray-500">Escolha como quer começar.</p><div className="mt-7 grid gap-3 sm:grid-cols-2"><button type="button" onClick={() => { setModoNovo("dm"); setMenuNovo(false); setBuscaContato(""); }} className="group flex min-h-28 items-center gap-4 rounded-2xl border border-gray-200 p-5 text-left transition hover:border-gray-400 hover:bg-gray-50"><span className="flex h-11 w-11 items-center justify-center rounded-xl bg-pensi-yellow text-gray-950"><MessageCircle size={20}/></span><span><span className="block text-base font-semibold text-gray-950">Nova mensagem</span><span className="mt-1 block text-sm text-gray-500">Encontre alguém para conversar</span></span><ArrowLeft size={16} className="ml-auto rotate-180 text-gray-400 transition group-hover:translate-x-1"/></button>{(ehAdmin || cargoAtual === "nucleo") && <button type="button" onClick={() => { setModoNovo("pendencias"); setMenuNovo(false); }} className="group flex min-h-28 items-center gap-4 rounded-2xl border border-gray-200 p-5 text-left transition hover:border-gray-400 hover:bg-gray-50"><span className="flex h-11 w-11 items-center justify-center rounded-xl bg-gray-100 text-gray-800"><Send size={19}/></span><span><span className="block text-base font-semibold text-gray-950">Enviar lembretes</span><span className="mt-1 block text-sm text-gray-500">Avisar sobre aulas pendentes</span></span><ArrowLeft size={16} className="ml-auto rotate-180 text-gray-400 transition group-hover:translate-x-1"/></button>}</div></div>
          : modoNovo === "dm" ? <div className="m-auto flex w-full max-w-2xl flex-col p-5 sm:p-10"><button type="button" onClick={() => { setModoNovo(null); setMenuNovo(true); }} className="mb-8 flex items-center gap-2 text-sm font-medium text-gray-500 transition hover:text-gray-900"><ArrowLeft size={17}/> Voltar</button><h3 className="text-2xl font-semibold tracking-tight text-gray-950">Nova conversa</h3><p className="mt-2 text-sm text-gray-500">Busque pelo nome ou e-mail da pessoa.</p><label className="relative mt-6 block"><Search size={17} className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400"/><input autoFocus value={buscaContato} onChange={(e) => setBuscaContato(e.target.value)} placeholder="Buscar pessoas" className="w-full rounded-xl border border-gray-200 bg-gray-50 py-3.5 pl-11 pr-4 text-sm outline-none transition focus:border-gray-400 focus:bg-white"/></label><div className="mt-4 max-h-[min(420px,50dvh)] overflow-y-auto">{contatos.filter((p) => normalizar(`${p.nome || p.email} ${p.email || ""}`).includes(normalizar(buscaContato))).slice(0, 50).map((p) => <button type="button" key={p.id} onClick={() => { setModoNovo(null); abrirContato(p); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition hover:bg-gray-50"><Avatar pessoa={p} nome={p.nome || p.email} tamanho="h-10 w-10"/><span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-gray-900">{p.nome || p.email || "Pessoa"}</span><span className="block truncate text-xs text-gray-500">{p.email}</span></span><span className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-700">Iniciar</span></button>)}{!contatos.length && <p className="p-4 text-sm text-gray-500">Nenhum contato disponível.</p>}{temMaisContatos && <div ref={sentinelaContatosRef} className="flex min-h-10 items-center justify-center text-xs text-gray-400">{carregandoContatos ? "Carregando mais pessoas..." : buscaContato.trim() ? <button type="button" onClick={() => carregarMaisContatos()} className="font-semibold underline">Buscar mais contatos</button> : "Role para carregar mais pessoas"}</div>}</div></div>
          : modoNovo === "pendencias" && (ehAdmin || cargoAtual === "nucleo") ? <div className="m-auto w-full max-w-2xl p-5 sm:p-10"><button type="button" onClick={() => { setModoNovo(null); setMenuNovo(true); }} className="mb-6 flex items-center gap-2 text-sm font-medium text-gray-500"><ArrowLeft size={17}/> Voltar</button><h3 className="text-xl font-semibold text-gray-950">Enviar lembretes</h3><p className="mt-1 text-sm text-gray-500">Escolha as unidades e os professores que receberão o aviso.</p><div className="mt-5 flex flex-wrap gap-2"><button type="button" onClick={() => setUnidadesAlerta([])} className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${!unidadesAlerta.length ? "border-gray-900 bg-gray-900 text-white" : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50"}`}>Todas</button>{unidadesDisponiveisAlerta.map((u) => <label key={u} className={`flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-xs transition ${unidadesAlerta.includes(u) ? "border-gray-900 bg-gray-900 text-white" : "border-gray-200 bg-white text-gray-700"}`}><input type="checkbox" className="accent-yellow-400" checked={unidadesAlerta.includes(u)} onChange={() => setUnidadesAlerta((atual) => atual.includes(u) ? atual.filter((v) => v !== u) : [...atual, u])}/>{u}</label>)}</div><div className="mt-4 max-h-52 overflow-y-auto rounded-xl border border-gray-100 px-3">{professoresAlertaFiltrados.map((p) => <label key={p.id} className="flex items-center gap-3 border-b border-gray-100 py-3 text-sm last:border-0"><input type="checkbox" checked={selecionadosGrupo.includes(p.id)} onChange={() => setSelecionadosGrupo((atual) => atual.includes(p.id) ? atual.filter((id) => id !== p.id) : [...atual, p.id])}/><span className="flex-1 font-medium text-gray-800">{p.nome || p.email}</span><span className="text-xs text-gray-500">{p.quantidadePendencias} pend.</span></label>)}</div><textarea value={textoGrupo} onChange={(e) => setTextoGrupo(e.target.value)} rows={3} className="mt-4 w-full rounded-xl border border-gray-200 p-3 text-sm outline-none focus:border-gray-400" aria-label="Mensagem privada de lembrete"/><button type="button" disabled={!selecionadosGrupo.some((id) => professoresAlertaFiltrados.some((p) => p.id === id)) || !textoGrupo.trim() || enviandoLembretes} onClick={criarGrupoLembrete} className="mt-3 rounded-xl bg-pensi-yellow px-5 py-3 text-sm font-semibold text-gray-950 transition hover:brightness-95 disabled:opacity-40">{enviandoLembretes ? "Enviando..." : `Enviar alertas (${professoresAlertaFiltrados.filter((p) => selecionadosGrupo.includes(p.id)).length})`}</button></div>
          : conversaAtiva ? (
            <>
              <header className="flex items-center gap-3 border-b border-gray-100 px-4 py-3 sm:px-6">
                <button type="button" className="rounded-full p-2 text-gray-500 hover:bg-gray-100 lg:hidden" onClick={() => setConversaAtiva(null)} aria-label="Voltar"><ArrowLeft size={18} /></button>
                <Avatar pessoa={contatosPorId.get(conversaAtiva.otherUid)} nome={conversaAtiva.otherName}/>
                <div className="min-w-0 flex-1"><h3 className="truncate text-sm font-semibold text-gray-950">{conversaAtiva.otherName}</h3><p className="mt-0.5 text-xs text-gray-500">{conversaAtiva.isReminder ? "Aviso" : "Mensagem direta"}</p></div>
                <button type="button" onClick={close} aria-label="Fechar directs" className="rounded-full p-2 text-gray-500 hover:bg-gray-100"><X size={18} /></button>
              </header>
              <div ref={scrollMensagensRef} onScroll={(event) => { if (event.currentTarget.scrollTop < 24) carregarMensagensAntigas(); }} className="flex-1 space-y-3 overflow-y-auto bg-white px-4 py-6 sm:px-8">
                {carregandoAntigas && <p className="text-center text-xs text-gray-400">Carregando mensagens anteriores...</p>}
                {!carregandoAntigas && temMensagensAntigas && <button type="button" onClick={carregarMensagensAntigas} className="mx-auto block rounded-lg px-3 py-1 text-xs font-medium text-gray-500 hover:bg-gray-50">Carregar mensagens anteriores</button>}
                {!mensagens.length && <div className="flex h-full min-h-48 items-center justify-center text-center text-sm text-gray-500">Sua conversa começa aqui.</div>}
                {mensagens.map((mensagem) => {
                  const minhaMensagem = mensagem.senderUid === user?.uid || mensagem.senderUid === "system";
                  const pessoa = minhaMensagem ? user : contatosPorId.get(conversaAtiva.otherUid);
                  const nome = conversaAtiva.isReminder ? "Alerta de aulas pendentes" : mensagem.senderName || (minhaMensagem ? user?.nome : conversaAtiva.otherName);
                  return <div key={mensagem.id} className={`flex items-end gap-2 ${minhaMensagem ? "justify-end" : "justify-start"}`}>
                    {!minhaMensagem && <Avatar pessoa={pessoa} nome={nome} tamanho="h-7 w-7"/>}
                    <div className="flex max-w-[82%] flex-col"><div className={`whitespace-pre-wrap break-words rounded-3xl px-4 py-2.5 text-sm leading-6 ${minhaMensagem ? "rounded-br-lg bg-amber-100 text-gray-900" : "rounded-bl-lg bg-gray-100 text-gray-900"}`}>{conversaAtiva.isReminder && <span className="mb-1 block text-[10px] font-semibold text-gray-600">{nome}</span>}{mensagem.text}</div><span className={`mt-1 text-[10px] text-gray-400 ${minhaMensagem ? "text-right" : ""}`}>{horaDaMensagem(mensagem.createdAt)}</span></div>
                  </div>;
                })}
              </div>
              {erro && <p role="alert" className="px-4 pt-2 text-xs font-semibold text-rose-600">{erro}</p>}
              <form onSubmit={enviar} className="flex items-end gap-2 border-t border-gray-100 bg-white p-3 pb-[max(12px,env(safe-area-inset-bottom))] sm:px-6 sm:py-4">
                <textarea
                  value={texto}
                  onChange={(event) => setTexto(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                      event.preventDefault();
                      event.currentTarget.form?.requestSubmit();
                    }
                  }}
                  maxLength={2000}
                  rows={1}
                  placeholder="Escreva uma mensagem..."
                  aria-label="Escreva uma mensagem"
                  className="max-h-32 min-h-11 min-w-0 flex-1 resize-y rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm outline-none transition placeholder:text-gray-400 focus:border-gray-400"
                />
                <button type="submit" disabled={!texto.trim()} aria-label="Enviar mensagem" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-pensi-yellow text-black transition hover:brightness-95 disabled:opacity-50"><Send size={17} /></button>
              </form>
            </>
          ) : <div className="m-auto max-w-sm p-8 text-center"><MessageCircle size={22} className="mx-auto mb-4 text-gray-400"/><h3 className="text-base font-semibold text-gray-900">Suas mensagens</h3><p className="mt-2 text-sm leading-6 text-gray-500">Selecione uma conversa ou inicie uma nova para falar com sua equipe.</p></div>}
        </div>
      </section>
    </div>,
    document.body
  );
}
