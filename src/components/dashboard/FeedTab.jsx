import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { Search, Filter, Loader2, ChevronLeft, ChevronRight } from "lucide-react";
import { collection, query, where, getDocs, getDoc, doc, limit, startAfter, orderBy, updateDoc, arrayUnion, arrayRemove, serverTimestamp, writeBatch } from "firebase/firestore";
import { db } from "../../services/firebase";
import { useMaterias } from "../../hooks/useMaterias";
import FeedList from "./feed/FeedList";
import { obterDataAtual } from "../../config/dataAtual";
import { getCachedData, saveCachedData, salvarFeedRecente } from "../../services/cache/cacheService";
import { criarNotificacao } from "../../services/activityNotifications";
import { atualizarCheckDoCacheProfessor } from "../../services/firestoreChecks";
import { agruparUnidades, extrairUnidades, unidadeDentroDoEscopo } from "../../utils/unidades";

const POSTS_POR_LOTE = 10;
const sessoesFeed = new Map();

function atualizarPostSessaoFeed(uid, chave, post) {
  const sessao = sessoesFeed.get(`${uid}:${chave}`);
  if (!sessao) return;
  const posts = new Map(sessao.posts.map((item) => [item.id, item]));
  posts.set(post.id, post);
  sessao.posts = [...posts.values()].sort((a, b) => b.dataHoraObj.getTime() - a.dataHoraObj.getTime());
  sessao.atualizadoEm = Date.now();
}

function formatarDataReal(dataStr) {
  if (!dataStr) return "";
  const partes = String(dataStr).split("-");
  if (partes.length === 3) return `${partes[2]}/${partes[1]}/${partes[0]}`;
  return dataStr;
}

function capitalizarDia(dia) {
  if (!dia) return "";
  return String(dia).charAt(0).toUpperCase() + String(dia).slice(1).toLowerCase();
}

function normalizarTexto(valor) {
  return String(valor || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().replace(/\s+/g, " ").toLowerCase();
}

function dataLocalString(data) {
  const ano = data.getFullYear();
  const mes = String(data.getMonth() + 1).padStart(2, "0");
  const dia = String(data.getDate()).padStart(2, "0");
  return `${ano}-${mes}-${dia}`;
}

function timestampAtualizacao(valor) {
  if (typeof valor?.toMillis === "function") return valor.toMillis();
  if (typeof valor?.toDate === "function") return valor.toDate().getTime();
  if (valor instanceof Date) return valor.getTime();
  const timestamp = typeof valor === "number" ? valor : Date.parse(String(valor || ""));
  return Number.isFinite(timestamp) ? timestamp : 0;
}

function mapearPostCheck(documento, user, materiasPorChave) {
  const data = documento.data();
  const professorUid = data.professorUid || data.uid || "";
  const perfil = professorUid === user?.uid ? user : null;
  const dataHora = data.criadoEm?.toDate
    ? data.criadoEm.toDate()
    : data.dataHora
      ? new Date(data.dataHora)
      : data.dataReal
        ? new Date(`${data.dataReal}T12:00:00`)
        : new Date(0);
  const dataHoraValida = !Number.isNaN(dataHora.getTime());

  return {
    id: documento.id,
    tipo: data.tipo || "aula",
    professor: perfil?.nome || data.professorNome || data.professorEmail?.split("@")[0] || "Professor",
    professorUid,
    disciplina: materiasPorChave[data.disciplina] || data.disciplina || "Disciplina",
    turma: data.serie || "",
    unidade: data.unidade || "Sem unidade",
    diaSemana: capitalizarDia(data.diaNome),
    dataReferencia: formatarDataReal(data.dataReal),
    status: data.status || "",
    justificativa: data.justificativa || "",
    decisaoJustificativa: data.decisaoJustificativa || "pendente",
    observacao: data.observacao || "",
    curtidoPor: Array.isArray(data.curtidoPor) ? data.curtidoPor : [],
    atualizadoEm: timestampAtualizacao(data.atualizadoEm),
    dataHoraObj: dataHoraValida ? dataHora : new Date(0),
    dataRealString: data.dataReal || "",
    dataHoraFormatada: dataHoraValida ? dataHora.toLocaleDateString("pt-BR") : "",
  };
}

function mapearAtividadeVinculo(atividade, user) {
  const dataHora = new Date(atividade.createdAt || 0);
  const dataHoraValida = !Number.isNaN(dataHora.getTime());
  const momento = dataHoraValida ? dataHora : new Date(0);
  const aprovada = atividade.type !== "affiliation_rejected";

  return {
    id: `affiliation-${atividade.id}`,
    sourceId: atividade.id,
    tipo: atividade.type || "affiliation_approved",
    professor: user?.nome || user?.displayName || "Você",
    professorUid: user?.uid || "",
    disciplina: aprovada ? "Solicitação de vínculo aprovada" : "Solicitação de vínculo recusada",
    turma: "",
    unidade: "",
    diaSemana: "",
    dataReferencia: dataHoraValida ? momento.toLocaleDateString("pt-BR") : "",
    dataRealString: dataHoraValida ? dataLocalString(momento) : "",
    dataHoraObj: momento,
    dataHoraFormatada: dataHoraValida
      ? momento.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })
      : "",
    actorName: atividade.actorName || "Equipe Pensi",
    observacao: atividade.message || `Sua solicitação de vínculo foi ${aprovada ? "aprovada" : "recusada"}.`,
  };
}

export default function FeedTab({ user, perfilAtivo, unidadeFoco, unidadesEscopo, focusNotification, onNotificationFocused, onChat, onFamily, onProfileOpen, onDirects, onReports }) {
  const { materias, carregandoMaterias } = useMaterias();
  const materiasPorChave = useMemo(() => Object.fromEntries(materias.map((item) => [item.key, item.nome])), [materias]);
  
  const [feedPosts, setFeedPosts] = useState([]);
  const [atividadesVinculo, setAtividadesVinculo] = useState([]);
  const [postNotificado, setPostNotificado] = useState(null);
  const [erroAtividade, setErroAtividade] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [favoritos, setFavoritos] = useState([]);
  
  const [busca, setBusca] = useState("");
  const [filtroTipoFeed, setFiltroTipoFeed] = useState("justificativa");
  const [filtroFavoritos, setFiltroFavoritos] = useState(false);
  
  const [filtroPeriodo, setFiltroPeriodo] = useState("mes");
  const [mesFiltro, setMesFiltro] = useState(() => obterDataAtual());
  const [dataInicioCustom, setDataInicioCustom] = useState("");
  const [dataFimCustom, setDataFimCustom] = useState("");
  
  const [filtroUnidade, setFiltroUnidade] = useState([]);
  
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const filterRef = useRef(null);
  
  const [comentariosAbertos, setComentariosAbertos] = useState({});
  const [temMaisPosts, setTemMaisPosts] = useState(true);
  const [carregandoMais, setCarregandoMais] = useState(false);
  const carregarMaisRef = useRef(null);
  const feedPostsRef = useRef([]);
  const temMaisPostsRef = useRef(true);
  const cursorPaginacaoRef = useRef(false);
  const feedCacheKeyRef = useRef("");
  const carregamentosPerfilRef = useRef(new Map());

  const isAdminOrNucleo = ["admin", "administrador", "nucleo"].includes(perfilAtivo);
  const isRegional = perfilAtivo === "regional";
  const isDirecao = ["diretor", "direcao", "coordenador"].includes(perfilAtivo);
  const isProfessor = perfilAtivo === "professor";

  useEffect(() => {
    if (!user?.uid) {
      setFavoritos([]);
      setAtividadesVinculo([]);
      return undefined;
    }

    setFavoritos(Array.isArray(user.favoritos) ? user.favoritos : []);
    setAtividadesVinculo((Array.isArray(user.feedActivities) ? user.feedActivities : [])
      .filter((atividade) => atividade?.type === "affiliation_approved" && atividade.id)
      .map((atividade) => mapearAtividadeVinculo(atividade, user)));
  }, [user]);

  useEffect(() => {
    if (!focusNotification?.id || !focusNotification.type?.startsWith("affiliation_")) return;
    const sourceId = focusNotification.sourceId || focusNotification.id;
    const atividade = atividadesVinculo.find((item) => item.sourceId === sourceId)
      || mapearAtividadeVinculo({
        id: sourceId,
        type: focusNotification.type,
        createdAt: focusNotification.createdAt?.toDate?.()?.toISOString?.() || new Date().toISOString(),
        actorName: focusNotification.actorName,
        message: focusNotification.message,
      }, user);

    setPostNotificado(atividade);
    setFiltroPeriodo("mes");
    if (atividade.dataHoraObj.getTime()) {
      setMesFiltro(new Date(atividade.dataHoraObj.getFullYear(), atividade.dataHoraObj.getMonth(), 1));
    }
    setFiltroFavoritos(false);
    setFiltroUnidade([]);
    setBusca("");
  }, [focusNotification?.id, focusNotification?.sourceId, focusNotification?.type, atividadesVinculo, user?.uid, user?.nome, user?.displayName]);

  useEffect(() => {
    const checkId = focusNotification?.checkId;
    if (!checkId) return undefined;
    let ativo = true;
    setPostNotificado(null);

    getDoc(doc(db, "checks", checkId)).then((snapshot) => {
      if (!ativo) return;
      if (!snapshot.exists()) throw new Error("A atividade não existe mais.");
      const post = mapearPostCheck(snapshot, user, materiasPorChave);
      setPostNotificado(post);
      setFiltroPeriodo("mes");
      const data = post.dataRealString
        ? new Date(`${post.dataRealString}T12:00:00`)
        : post.dataHoraObj;
      if (!Number.isNaN(data.getTime()) && data.getTime()) {
        setMesFiltro(new Date(data.getFullYear(), data.getMonth(), 1));
      }
      setFiltroTipoFeed(post.tipo === "aula" ? "aula" : "justificativa");
      setFiltroFavoritos(false);
      setFiltroUnidade([]);
      setBusca("");
    }).catch((error) => {
      if (!ativo) return;
      console.error("Erro ao localizar a atividade da notificação:", error);
      setErroAtividade("Não foi possível abrir a atividade desta notificação.");
    });

    return () => {
      ativo = false;
    };
  }, [focusNotification?.checkId, focusNotification?.id, materiasPorChave, user?.uid, user?.nome, user?.displayName]);

  async function abrirPerfilProfessor(uid) {
    if (!uid || !user?.uid) return;
    if (uid === user.uid) {
      onProfileOpen?.({ ...user, id: user.uid });
      return;
    }

    try {
      let carregamento = carregamentosPerfilRef.current.get(uid);
      if (!carregamento) {
        carregamento = (async () => {
          const chaveDetalhe = `users:detail:${uid}`;
          const cached = await getCachedData(user.uid, chaveDetalhe);
          if (cached?.data) return cached.data;
          const snapshot = await getDoc(doc(db, "users", uid));
          if (!snapshot.exists()) throw new Error("O perfil deste professor não existe mais.");
          const perfil = { id: snapshot.id, ...snapshot.data() };
          await saveCachedData(user.uid, chaveDetalhe, perfil);
          return perfil;
        })().finally(() => carregamentosPerfilRef.current.delete(uid));
        carregamentosPerfilRef.current.set(uid, carregamento);
      }
      const perfil = await carregamento;
      onProfileOpen?.(perfil);
    } catch (error) {
      console.error("Erro ao carregar o perfil do professor pelo Feed:", error);
      setErroAtividade("Não foi possível carregar o perfil deste professor.");
    }
  }

  useEffect(() => {
    function handleClickOutside(event) {
      if (filterRef.current && !filterRef.current.contains(event.target)) {
        setIsFilterOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const alternarFavorito = async (uid) => {
    if (!uid || !user?.uid) return;
    const estaFavorito = favoritos.includes(uid);
    setFavoritos((atuais) => estaFavorito ? atuais.filter((id) => id !== uid) : [...atuais, uid]);
    try {
      await updateDoc(doc(db, "users", user.uid), { favoritos: estaFavorito ? arrayRemove(uid) : arrayUnion(uid) });
    } catch (error) {
      setFavoritos((atuais) => estaFavorito ? [...atuais, uid] : atuais.filter((id) => id !== uid));
      console.error("Erro ao atualizar favorito:", error);
    }
  };

  const decidirJustificativa = async (post, decisao) => {
    try {
      const aprovada = decisao === "aprovada";
      const batch = writeBatch(db);
      batch.update(doc(db, "checks", post.id), { decisaoJustificativa: decisao, status: aprovada ? "Justificado" : "Pendente", justificativaDecididaPor: user.uid, justificativaDecididaEm: serverTimestamp(), atualizadoEm: serverTimestamp() });
      if (post.professorUid && post.professorUid !== user.uid) {
        const nome = user.nome || user.displayName || "A equipe da escola";
        const notificacao = criarNotificacao(post.professorUid, {
          type: "justification",
          title: aprovada ? "Justificativa aceita" : "Justificativa recusada",
          message: `${nome} ${aprovada ? "aceitou" : "recusou"} sua justificativa de ${post.disciplina}${post.turma ? ` · ${post.turma}` : ""}.`,
          actorUid: user.uid,
          checkId: post.id,
          sourceId: post.id,
        });
        if (notificacao) batch.set(notificacao.ref, notificacao.data);
      }
      await batch.commit();
      const atualizacao = { decisaoJustificativa: decisao, status: aprovada ? "Justificado" : "Pendente", atualizadoEm: Date.now() };
      const postAtualizado = feedPosts.find((item) => item.id === post.id);
      setFeedPosts((atuais) => atuais.map((item) => item.id === post.id ? { ...item, ...atualizacao } : item));
      await atualizarCheckDoCacheProfessor(post.professorUid, {
        id: post.id,
        ...atualizacao,
        atualizadoEm: new Date().toISOString(),
      });
      if (postAtualizado && feedCacheKeyRef.current) {
        const atualizado = { ...postAtualizado, ...atualizacao };
        atualizarPostSessaoFeed(user.uid, feedCacheKeyRef.current, atualizado);
        salvarFeedRecente(user.uid, feedCacheKeyRef.current, [atualizado]).catch(() => {});
      }
    } catch (error) {
      console.error("Erro ao decidir justificativa:", error);
      setErroAtividade("Não foi possível registrar a decisão da justificativa.");
    }
  };

  const alternarCurtida = async (post) => {
    if (!user?.uid || !post?.id) return;
    setErroAtividade("");
    const curtidoAntes = Array.isArray(post.curtidoPor) && post.curtidoPor.includes(user.uid);
    const atualizacaoLocal = (lista, curtir) => lista.map((item) => {
      if (item.id !== post.id) return item;
      const curtidas = new Set(Array.isArray(item.curtidoPor) ? item.curtidoPor : []);
      if (curtir) curtidas.add(user.uid);
      else curtidas.delete(user.uid);
      return { ...item, curtidoPor: [...curtidas] };
    });
    setFeedPosts((lista) => atualizacaoLocal(lista, !curtidoAntes));
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, "checks", post.id), {
        curtidoPor: curtidoAntes ? arrayRemove(user.uid) : arrayUnion(user.uid),
        atualizadoEm: serverTimestamp(),
      });
      if (!curtidoAntes && post.professorUid && post.professorUid !== user.uid) {
        const nome = user.nome || user.displayName || user.email?.split("@")[0] || "Alguém";
        const notificacao = criarNotificacao(post.professorUid, {
          type: "like",
          title: "Curtiram sua atividade",
          message: `${nome} curtiu sua atividade de ${post.disciplina}${post.turma ? ` · ${post.turma}` : ""}.`,
          actorUid: user.uid,
          checkId: post.id,
          sourceId: post.id,
        });
        if (notificacao) batch.set(notificacao.ref, notificacao.data);
      }
      await batch.commit();
      const postAtualizado = {
        ...post,
        atualizadoEm: Date.now(),
        curtidoPor: curtidoAntes
          ? (post.curtidoPor || []).filter((uid) => uid !== user.uid)
          : [...new Set([...(post.curtidoPor || []), user.uid])],
      };
      if (feedCacheKeyRef.current) {
        atualizarPostSessaoFeed(user.uid, feedCacheKeyRef.current, postAtualizado);
        salvarFeedRecente(user.uid, feedCacheKeyRef.current, [postAtualizado]).catch((error) => {
          console.warn("Não foi possível salvar as curtidas no cache do Feed:", error);
        });
      }
    } catch (error) {
      console.error("Erro ao curtir atividade:", error);
      setFeedPosts((lista) => atualizacaoLocal(lista, curtidoAntes));
      setErroAtividade("Não foi possível atualizar a curtida. Tente novamente.");
    }
  };

  const unidadesPermitidas = useMemo(() => {
    const unidades = extrairUnidades(unidadesEscopo);
    if (isDirecao && unidades.length === 0) {
      return extrairUnidades(unidadeFoco || user?.unidade);
    }
    return unidades;
  }, [unidadesEscopo, isDirecao, unidadeFoco, user?.unidade]);

  const unidadesPermitidasNormalizadas = useMemo(() => unidadesPermitidas.map(normalizarTexto), [unidadesPermitidas]);

  useEffect(() => {
    if (carregandoMaterias) {
      setCarregando(true);
      return undefined;
    }
    if (!user?.uid || !perfilAtivo) {
      setFeedPosts([]);
      feedPostsRef.current = [];
      setCarregando(false);
      setTemMaisPosts(false);
      temMaisPostsRef.current = false;
      return undefined;
    }
    if ((isDirecao || isRegional) && unidadesPermitidas.length === 0) {
      setFeedPosts([]);
      feedPostsRef.current = [];
      setCarregando(false);
      setTemMaisPosts(false);
      temMaisPostsRef.current = false;
      setErroAtividade("Nenhuma unidade está associada ao escopo deste perfil.");
      return undefined;
    }
    let ativo = true;
    const unidadesSelecionadas = [...new Set(filtroUnidade.map((unidade) => String(unidade || "").trim()).filter(Boolean))];
    const unidadesParaConsulta = isDirecao || isRegional
      ? unidadesPermitidas.filter((unidade) =>
        !unidadesSelecionadas.length
        || unidadesSelecionadas.some((selecionada) => normalizarTexto(selecionada) === normalizarTexto(unidade))
      )
      : unidadesSelecionadas;
    const restringeUnidades = isDirecao || isRegional || unidadesSelecionadas.length > 0;
    const gruposConsulta = restringeUnidades ? agruparUnidades(unidadesParaConsulta) : [null];
    if (restringeUnidades && gruposConsulta.length === 0) {
      setFeedPosts([]);
      feedPostsRef.current = [];
      setCarregando(false);
      setTemMaisPosts(false);
      temMaisPostsRef.current = false;
      return undefined;
    }
    const cursores = gruposConsulta.map(() => null);
    const consultaCompatibilidade = gruposConsulta.map(() => false);
    const consultaTemMais = gruposConsulta.map(() => true);
    let bloqueado = false;
    let postsAcumulados = [];
    const base = mesFiltro instanceof Date ? mesFiltro : obterDataAtual();
    let inicio;
    let fim;
    if (filtroPeriodo === "mes") {
      inicio = dataLocalString(new Date(base.getFullYear(), base.getMonth(), 1));
      fim = dataLocalString(new Date(base.getFullYear(), base.getMonth() + 1, 0));
    } else if (filtroPeriodo === "anual") {
      inicio = `${base.getFullYear()}-01-01`;
      fim = `${base.getFullYear()}-12-31`;
    } else if (dataInicioCustom && dataFimCustom) {
      inicio = dataInicioCustom;
      fim = dataFimCustom;
    } else {
      setFeedPosts([]);
      feedPostsRef.current = [];
      setCarregando(false);
      setTemMaisPosts(false);
      temMaisPostsRef.current = false;
      return undefined;
    }

    const chaveCacheFeed = `feed:principal:${perfilAtivo}:${filtroTipoFeed}:${JSON.stringify({
      unidades: [...unidadesPermitidasNormalizadas].sort(),
      filtroUnidade: unidadesSelecionadas.sort(),
      inicio,
      fim,
    })}`;
    const chaveSessaoFeed = `${user.uid}:${chaveCacheFeed}`;
    const agora = Date.now();
    sessoesFeed.forEach((sessao, chave) => {
      if (agora - sessao.atualizadoEm >= 5 * 60_000) sessoesFeed.delete(chave);
    });
    const sessaoSalva = sessoesFeed.get(chaveSessaoFeed);
    const sessaoValida = Boolean(sessaoSalva);
    cursorPaginacaoRef.current = sessaoValida;
    if (sessaoValida) {
      postsAcumulados = sessaoSalva.posts;
      cursores.splice(0, cursores.length, ...sessaoSalva.cursores);
      consultaTemMais.splice(0, consultaTemMais.length, ...sessaoSalva.consultaTemMais);
      consultaCompatibilidade.splice(0, consultaCompatibilidade.length, ...sessaoSalva.consultaCompatibilidade);
      setFeedPosts(postsAcumulados);
      feedPostsRef.current = postsAcumulados;
      setCarregando(false);
    }
    feedCacheKeyRef.current = chaveCacheFeed;
    let cacheInicial = sessaoValida;
    const abrirCache = sessaoValida ? Promise.resolve() : getCachedData(user.uid, chaveCacheFeed).then((record) => {
      if (!ativo) return;
      if (record?.data?.length) {
        cacheInicial = true;
        postsAcumulados = record.data.slice(0, POSTS_POR_LOTE);
        setFeedPosts(postsAcumulados);
        feedPostsRef.current = postsAcumulados;
        setCarregando(false);
      } else {
        setFeedPosts([]);
        feedPostsRef.current = [];
      }
    }).catch((error) => {
      console.warn("Não foi possível abrir o cache do Feed:", error);
      if (ativo) setFeedPosts([]);
    });
    setErroAtividade("");
    setTemMaisPosts(sessaoValida ? consultaTemMais.some(Boolean) : true);
    temMaisPostsRef.current = sessaoValida ? consultaTemMais.some(Boolean) : true;
    if (!sessaoValida) setCarregando(true);
    setCarregandoMais(false);

    async function carregarProximaPagina() {
      if (!ativo || bloqueado || !consultaTemMais.some(Boolean)) return false;
      bloqueado = true;
      const primeiraPagina = cursores.every((cursor) => !cursor);
      if (primeiraPagina && !cacheInicial) setCarregando(true);
      else setCarregandoMais(true);
      try {
        const snapshots = await Promise.all(gruposConsulta.map(async (grupo, indice) => {
          if (!consultaTemMais[indice]) return null;
          const criarConsulta = (semFiltroDeData) => {
            const filtros = isProfessor ? [where("professorUid", "==", user.uid)] : [];
            filtros.push(where("tipo", "==", filtroTipoFeed));
            if (grupo?.length === 1) filtros.push(where("unidade", "==", grupo[0]));
            else if (grupo?.length) filtros.push(where("unidade", "in", grupo));
            if (!semFiltroDeData) filtros.push(where("dataReal", ">=", inicio), where("dataReal", "<=", fim));
            let consulta = query(collection(db, "checks"), ...filtros, orderBy("dataReal", "desc"));
            if (cursores[indice]) consulta = query(consulta, startAfter(cursores[indice]), limit(POSTS_POR_LOTE));
            else consulta = query(consulta, limit(POSTS_POR_LOTE));
            return consulta;
          };
          try {
            return await getDocs(criarConsulta(consultaCompatibilidade[indice]));
          } catch (erroConsulta) {
            if (erroConsulta.code !== "failed-precondition" || consultaCompatibilidade[indice] || !grupo?.length) throw erroConsulta;
            consultaCompatibilidade[indice] = true;
            return getDocs(criarConsulta(true));
          }
        }));
        if (!ativo) return;
        const documentos = [];
        const idsDaConsulta = new Set();
        snapshots.forEach((snapshot, indice) => {
          if (!snapshot) return;
          cursores[indice] = snapshot.docs.at(-1) || cursores[indice];
          consultaTemMais[indice] = snapshot.docs.length === POSTS_POR_LOTE;
          documentos.push(...snapshot.docs);
        });
        const aindaTemPosts = consultaTemMais.some(Boolean);
        setTemMaisPosts(aindaTemPosts);
        temMaisPostsRef.current = aindaTemPosts;
        cursorPaginacaoRef.current = true;

        const docsValidos = documentos.filter((item) => {
          if (idsDaConsulta.has(item.id)) return false;
          idsDaConsulta.add(item.id);
          const data = item.data();
          const dia = String(data.dataReal || "").slice(0, 10);
          return dia >= inicio && dia <= fim
            && (!(isDirecao || isRegional) || unidadeDentroDoEscopo(data.unidade, unidadesPermitidas));
        });
        const posts = docsValidos
          .filter((documento) => {
            const data = documento.data();
            const unidade = data.unidade || "Sem unidade";
            return (!isProfessor || data.professorUid === user.uid)
              && (!(isDirecao || isRegional) || unidadesPermitidasNormalizadas.includes(normalizarTexto(unidade)));
          })
          .map((documento) => mapearPostCheck(documento, user, materiasPorChave));
        const unidos = new Map(postsAcumulados.map((post) => [post.id, post]));
        posts.forEach((post) => unidos.set(post.id, post));
        postsAcumulados = [...unidos.values()].sort((a, b) => b.dataHoraObj.getTime() - a.dataHoraObj.getTime());
        setFeedPosts(postsAcumulados);
        feedPostsRef.current = postsAcumulados;
        sessoesFeed.set(chaveSessaoFeed, {
          atualizadoEm: Date.now(),
          posts: postsAcumulados,
          cursores: [...cursores],
          consultaTemMais: [...consultaTemMais],
          consultaCompatibilidade: [...consultaCompatibilidade],
        });
        salvarFeedRecente(user.uid, chaveCacheFeed, posts).catch((error) => console.warn("Não foi possível salvar o Feed no cache:", error));
      } catch (err) {
        console.error("Erro ao buscar página do feed:", err);
        if (ativo && primeiraPagina) {
          setFeedPosts([]);
          feedPostsRef.current = [];
        }
        if (ativo) setErroAtividade("Não foi possível carregar as atividades deste perfil. Verifique as permissões e tente novamente.");
        if (ativo) {
          setTemMaisPosts(false);
          temMaisPostsRef.current = false;
        }
      } finally {
        bloqueado = false;
        if (ativo) {
          setCarregando(false);
          setCarregandoMais(false);
        }
      }
      return consultaTemMais.some(Boolean);
    }

    carregarMaisRef.current = carregarProximaPagina;
    abrirCache.finally(() => {
      if (ativo && !sessaoValida) carregarProximaPagina();
    });
    return () => {
      ativo = false;
      carregarMaisRef.current = null;
    };
  }, [user, perfilAtivo, unidadeFoco, isAdminOrNucleo, isDirecao, isProfessor, isRegional, unidadesPermitidas, unidadesPermitidasNormalizadas, materiasPorChave, carregandoMaterias, filtroTipoFeed, filtroPeriodo, mesFiltro, dataInicioCustom, dataFimCustom, filtroUnidade]);

  const postsDisponiveis = useMemo(() => {
    const unicos = new Map();
    [...feedPosts, ...atividadesVinculo, ...(postNotificado ? [postNotificado] : [])]
      .forEach((post) => unicos.set(post.id, post));
    return [...unicos.values()].sort((a, b) =>
      (b.dataHoraObj?.getTime() || 0) - (a.dataHoraObj?.getTime() || 0)
    );
  }, [feedPosts, atividadesVinculo, postNotificado]);

  const unidadesFiltro = useMemo(() => {
    if (isAdminOrNucleo) {
      return [...new Set(postsDisponiveis.map((post) => post.unidade).filter(Boolean))]
        .sort((a, b) => a.localeCompare(b, "pt-BR"));
    }
    return unidadesPermitidas;
  }, [isAdminOrNucleo, postsDisponiveis, unidadesPermitidas]);

  const filtrarPosts = useCallback((posts) => {
    const base = mesFiltro instanceof Date ? mesFiltro : obterDataAtual();
    const inicioMesFiltro = new Date(base.getFullYear(), base.getMonth(), 1);
    const fimMesFiltro = new Date(base.getFullYear(), base.getMonth() + 1, 0);
    const inicioMesString = dataLocalString(inicioMesFiltro);
    const fimMesString = dataLocalString(fimMesFiltro);

    return posts.filter((post) => {
      if (filtroFavoritos && !favoritos.includes(post.professorUid)) return false;
      const atividadeVinculo = post.tipo?.startsWith("affiliation_");
      if (!atividadeVinculo && filtroTipoFeed === "aula" && post.tipo !== "aula") return false;
      if (!atividadeVinculo && filtroTipoFeed === "justificativa" && post.tipo !== "justificativa") return false;

      const dataStr = post.dataRealString;
      if (filtroPeriodo === "mes" && (dataStr < inicioMesString || dataStr > fimMesString)) return false;
      if (filtroPeriodo === "anual" && !dataStr.startsWith(base.getFullYear().toString())) return false;
      if (filtroPeriodo === "custom") {
        const start = dataInicioCustom || "1970-01-01";
        const end = dataFimCustom || "2100-01-01";
        if (dataStr < start || dataStr > end) return false;
      }

      if (filtroUnidade.length > 0 && !filtroUnidade.some(u => normalizarTexto(u) === normalizarTexto(post.unidade))) return false;
      
      if (busca) {
        const termo = normalizarTexto(busca);
        if (!normalizarTexto(post.disciplina).includes(termo) &&
            !normalizarTexto(post.turma).includes(termo) &&
            !normalizarTexto(post.unidade).includes(termo) &&
            !normalizarTexto(post.professor).includes(termo)) return false;
      }
      return true;
    });
  }, [filtroFavoritos, favoritos, filtroTipoFeed, filtroPeriodo, mesFiltro, dataInicioCustom, dataFimCustom, filtroUnidade, busca]);
  const [paginaAtual, setPaginaAtual] = useState(1);
  const totalPaginasCarregadas = Math.ceil(feedPosts.length / POSTS_POR_LOTE);
  const totalPaginas = Math.max(
    paginaAtual,
    totalPaginasCarregadas,
    temMaisPosts ? paginaAtual + 1 : paginaAtual
  );
  const postsPaginados = useMemo(() => {
    const inicio = (paginaAtual - 1) * POSTS_POR_LOTE;
    const postsDaPagina = feedPosts.slice(inicio, inicio + POSTS_POR_LOTE);
    const extrasDaPrimeiraPagina = paginaAtual === 1
      ? [...atividadesVinculo, ...(postNotificado ? [postNotificado] : [])]
      : [];
    const postsUnicos = new Map(
      [...postsDaPagina, ...extrasDaPrimeiraPagina].map((post) => [post.id, post])
    );
    return filtrarPosts([...postsUnicos.values()]
      .sort((a, b) => (b.dataHoraObj?.getTime() || 0) - (a.dataHoraObj?.getTime() || 0))
      .slice(0, POSTS_POR_LOTE));
  }, [feedPosts, paginaAtual, atividadesVinculo, postNotificado, filtrarPosts]);

  useEffect(() => {
    setPaginaAtual(1);
  }, [filtroTipoFeed, filtroPeriodo, mesFiltro, dataInicioCustom, dataFimCustom, filtroUnidade, busca, filtroFavoritos]);

  const irParaPagina = async (pagina) => {
    const alvo = Math.max(1, pagina);
    const necessario = alvo * POSTS_POR_LOTE;
    if (feedPostsRef.current.length < necessario && temMaisPostsRef.current) {
      if (!cursorPaginacaoRef.current && feedPostsRef.current.length > 0) {
        await carregarMaisRef.current?.();
      }
    }
    if (feedPostsRef.current.length < necessario && temMaisPostsRef.current) {
      await carregarMaisRef.current?.();
    }
    if (alvo <= Math.ceil(feedPostsRef.current.length / POSTS_POR_LOTE)) {
      setPaginaAtual(alvo);
    }
  };

  useEffect(() => {
    if (!focusNotification) return undefined;
    const postId = focusNotification.checkId
      || (focusNotification.type?.startsWith("affiliation_") ? `affiliation-${focusNotification.sourceId || focusNotification.id}` : "");
    if (!postId || !postsPaginados.some((post) => post.id === postId)) return undefined;

    const frame = requestAnimationFrame(() => {
      const elemento = document.getElementById(`feed-post-${postId}`);
      if (!elemento) return;
      elemento.scrollIntoView({ behavior: "smooth", block: "center" });
      onNotificationFocused?.();
    });
    return () => cancelAnimationFrame(frame);
  }, [focusNotification, postsPaginados, onNotificationFocused]);

  const toggleComentarios = (id) => setComentariosAbertos((prev) => ({ ...prev, [id]: !prev[id] }));

  return (
    <>
    <div className="h-[740px] p-5">
      <div className="mb-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#111]">Feed</h1>
          <p className="text-gray-500 text-sm mt-1">Acompanhe as atualizações e registros da sua escola.</p>
        </div>
        
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative">
            <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" />
            <input 
              type="text" 
              placeholder="Pesquisar..." 
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              className="w-full sm:w-64 h-10 bg-gray-100/80 hover:bg-gray-100 focus:bg-white border border-transparent focus:border-gray-300 focus:ring-4 focus:ring-gray-100 rounded-full pl-11 pr-10 text-sm font-medium text-gray-900 outline-none transition-all placeholder:text-gray-400"
            />
          </div>
          
          <div className="relative shrink-0" ref={filterRef}>
            <button 
              onClick={() => setIsFilterOpen(!isFilterOpen)}
              className={`flex h-10 w-10 items-center justify-center rounded-2xl bg-black text-white shadow-sm transition-all duration-300 hover:opacity-80 ${
                isFilterOpen || filtroUnidade.length || filtroPeriodo !== "mes" || filtroTipoFeed !== "justificativa" || filtroFavoritos
                  ? "ring-2 ring-black ring-offset-2"
                  : ""
              }`}
              title="Filtros"
              aria-label="Filtros do feed"
            >
              <Filter size={18} />
            </button>

            {isFilterOpen && (
              <div className="absolute right-0 top-full z-50 mt-3 max-h-[80vh] w-72 overflow-y-auto rounded-2xl border border-gray-200 bg-white p-4 shadow-xl animate-fade-in">
                <div className="mb-4">
                  <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-2 block">Mostrar</span>
                  <div className="flex gap-1.5 bg-gray-50 p-1 rounded-xl border border-gray-100">
                    {[{id:"justificativa", l:"Justificativas"}, {id:"aula", l:"Aulas"}].map(t => (
                      <button
                        key={t.id}
                        onClick={() => setFiltroTipoFeed(t.id)}
                        aria-pressed={filtroTipoFeed === t.id}
                        className={`flex-1 rounded-lg py-2 text-xs font-bold transition-all ${
                          filtroTipoFeed === t.id
                            ? "bg-gray-900 text-white"
                            : "text-gray-500 hover:bg-gray-100 hover:text-gray-900"
                        }`}
                      >
                        {t.l}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="mb-4">
                  <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-2 block">Período</span>
                  <div className="flex gap-1.5 bg-gray-50 p-1 rounded-xl border border-gray-100">
                    {[{id:"mes", l:"Mensal"}, {id:"anual", l:"Anual"}, {id:"custom", l:"Custom"}].map(p => (
                      <button
                        key={p.id}
                        onClick={() => setFiltroPeriodo(p.id)}
                        aria-pressed={filtroPeriodo === p.id}
                        className={`flex-1 rounded-lg py-2 text-xs font-bold transition-all ${
                          filtroPeriodo === p.id
                            ? "bg-gray-900 text-white"
                            : "text-gray-500 hover:bg-gray-100 hover:text-gray-900"
                        }`}
                      >
                        {p.l}
                      </button>
                    ))}
                  </div>
                </div>

                {filtroPeriodo === "custom" && (
                  <div className="mb-4 space-y-2">
                    <label className="flex items-center justify-between gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs text-gray-500">
                      De
                      <input
                        type="date"
                        value={dataInicioCustom}
                        onChange={(event) => setDataInicioCustom(event.target.value)}
                        className="min-w-0 bg-transparent text-xs text-gray-800 outline-none"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs text-gray-500">
                      Até
                      <input
                        type="date"
                        min={dataInicioCustom || undefined}
                        value={dataFimCustom}
                        onChange={(event) => setDataFimCustom(event.target.value)}
                        className="min-w-0 bg-transparent text-xs text-gray-800 outline-none"
                      />
                    </label>
                  </div>
                )}

                {unidadesFiltro.length > 0 && (
                  <div className="mb-4">
                    <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-2 block">Unidade</span>
                    <select 
                      value={filtroUnidade[0] || "todas"} 
                      onChange={(e) => setFiltroUnidade(e.target.value === "todas" ? [] : [e.target.value])}
                      className="w-full text-sm font-semibold text-gray-700 p-2 bg-gray-50 border border-gray-200 rounded-xl outline-none focus:border-gray-400 appearance-none cursor-pointer"
                    >
                      <option value="todas">Todas as Unidades</option>
                      {unidadesFiltro.map(u => <option key={u} value={u}>{u}</option>)}
                    </select>
                  </div>
                )}

                <div className="flex items-center gap-2 mt-2">
                  <input type="checkbox" id="favoritos" checked={filtroFavoritos} onChange={(e) => setFiltroFavoritos(e.target.checked)} className="accent-black w-4 h-4 cursor-pointer" />
                  <label htmlFor="favoritos" className="text-sm font-semibold text-gray-700 cursor-pointer">Apenas favoritos</label>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <FeedList 
        carregando={carregando || (postsPaginados.length === 0 && temMaisPosts)}
        posts={postsPaginados} 
        comentariosAbertos={comentariosAbertos} 
        toggleComentarios={toggleComentarios} 
        user={user} 
        favoritos={favoritos}
        onToggleFavorito={alternarFavorito}
        onProfileOpen={abrirPerfilProfessor}
        podeDecidirJustificativa={isAdminOrNucleo || isDirecao}
        onDecidirJustificativa={decidirJustificativa}
        onToggleCurtida={alternarCurtida}
      />

      {erroAtividade && <p role="alert" className="mb-4 rounded-xl bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">{erroAtividade}</p>}
      {(totalPaginas > 1 || temMaisPosts) && (
        <nav aria-label="Paginação do feed" className="flex items-center justify-center gap-3 py-5">
          <button
            type="button"
            disabled={paginaAtual <= 1 || carregando || carregandoMais}
            onClick={() => irParaPagina(paginaAtual - 1)}
            className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronLeft size={16} /> Anterior
          </button>
          <span className="text-sm font-medium text-gray-500">
            Página {paginaAtual} de {totalPaginas}
          </span>
          <button
            type="button"
            disabled={(!temMaisPosts && paginaAtual >= totalPaginasCarregadas) || carregando || carregandoMais}
            onClick={() => irParaPagina(paginaAtual + 1)}
            className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Próximo <ChevronRight size={16} />
          </button>
          {carregandoMais && <Loader2 aria-label="Carregando atividades" size={16} className="animate-spin text-gray-400" />}
        </nav>
      )}
    </div>
    </>
  );
}