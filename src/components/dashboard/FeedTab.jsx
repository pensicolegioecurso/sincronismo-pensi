import { useState, useEffect, useRef, useMemo } from "react";
import { collection, query, where, getDocs, getDoc, doc, documentId, limit, startAfter, updateDoc, arrayUnion, arrayRemove, serverTimestamp } from "firebase/firestore";
import { db } from "../../services/firebase";
import { useMaterias } from "../../hooks/useMaterias";
import FeedHeader from "./feed/FeedHeader";
import FeedList from "./feed/FeedList";
import { ChatModal } from "../../features/chat/components/ChatModal";
import { useChatModal } from "../../features/chat/hooks/useChatModal";
import { obterDataAtual } from "../../config/dataAtual";
import { getCachedData, salvarFeedRecente } from "../../services/cache/cacheService";

const POSTS_POR_LOTE = 20;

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

export default function FeedTab({ user, perfilAtivo, unidadeFoco, unidadesEscopo, onChat, onFamily, onProfileOpen, onDirects, onReports }) {
  const { materias, carregandoMaterias } = useMaterias();
  const materiasPorChave = useMemo(() => Object.fromEntries(materias.map((item) => [item.key, item.nome])), [materias]);
  const chat = useChatModal();
  const [feedPosts, setFeedPosts] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [perfis, setPerfis] = useState({});
  const [favoritos, setFavoritos] = useState([]);
  
  const [busca, setBusca] = useState("");
  const [filtroTipoFeed, setFiltroTipoFeed] = useState("tudo");
  const [filtroFavoritos, setFiltroFavoritos] = useState(false);
  
  const [filtroPeriodo, setFiltroPeriodo] = useState("mes");
  const [mesFiltro, setMesFiltro] = useState(() => obterDataAtual());
  const [dataInicioCustom, setDataInicioCustom] = useState("");
  const [dataFimCustom, setDataFimCustom] = useState("");
  
  const [filtroRegional, setFiltroRegional] = useState([]);
  const [filtroUnidade, setFiltroUnidade] = useState([]);
  const [regionaisDisponiveis, setRegionaisDisponiveis] = useState([]);
  
  const [comentariosAbertos, setComentariosAbertos] = useState({});
  const [temMaisPosts, setTemMaisPosts] = useState(true);
  const [carregandoMais, setCarregandoMais] = useState(false);
  const carregarMaisRef = useRef(null);
  const sentinelaRef = useRef(null);
  const feedCacheKeyRef = useRef("");

  const isAdminOrNucleo = ["admin", "administrador", "nucleo"].includes(perfilAtivo);
  const isRegional = perfilAtivo === "regional";
  const isDirecao = ["diretor", "direcao", "coordenador"].includes(perfilAtivo);
  const isProfessor = perfilAtivo === "professor";

  const unidadesEscopoKey = JSON.stringify(unidadesEscopo || []);

  useEffect(() => {
    if (!user?.uid) return;
    let cancelado = false;
    getDoc(doc(db, "users", user.uid)).then((snapshot) => {
      if (!cancelado) setFavoritos(snapshot.exists() ? snapshot.data().favoritos || [] : []);
    }).catch((error) => console.error("Erro ao carregar favoritos:", error));
    return () => { cancelado = true; };
  }, [user?.uid]);

  const alternarFavorito = async (uid) => {
    if (!uid || !user?.uid || uid === user.uid) return;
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
      await updateDoc(doc(db, "checks", post.id), { decisaoJustificativa: decisao, status: aprovada ? "Justificado" : "Pendente", justificativaDecididaPor: user.uid, justificativaDecididaEm: serverTimestamp() });
      const atualizacao = { decisaoJustificativa: decisao, status: aprovada ? "Justificado" : "Pendente" };
      const postAtualizado = feedPosts.find((item) => item.id === post.id);
      setFeedPosts((atuais) => atuais.map((item) => item.id === post.id ? { ...item, ...atualizacao } : item));
      if (postAtualizado && feedCacheKeyRef.current) salvarFeedRecente(user.uid, feedCacheKeyRef.current, [{ ...postAtualizado, ...atualizacao }]).catch(() => {});
    } catch (error) { console.error("Erro ao decidir justificativa:", error); }
  };

  const unidadesPermitidas = useMemo(() => {
    let unidades = [];
    try {
      const escopo = JSON.parse(unidadesEscopoKey);
      if (Array.isArray(escopo)) {
        unidades = escopo.map((item) => typeof item === "string" ? item : (item?.nome || item?.unidade || item?.label || "")).filter(Boolean);
      }
    } catch { unidades = []; }
    if (isDirecao && unidades.length === 0) {
      const unidadeFallback = unidadeFoco || user?.unidade?.split(",")[0]?.trim();
      if (unidadeFallback) unidades.push(unidadeFallback);
    }
    return unidades;
  }, [unidadesEscopoKey, isDirecao, unidadeFoco, user?.unidade]);

  const unidadesPermitidasNormalizadas = useMemo(() => unidadesPermitidas.map(normalizarTexto), [unidadesPermitidas]);

  // Carregar Regionais se for Admin/Nucleo
  useEffect(() => {
    if (!isAdminOrNucleo) return;
    async function loadRegionais() {
      const snap = await getDocs(query(collection(db, "users"), where("cargos", "array-contains", "regional")));
      const regs = [];
      snap.forEach(doc => {
        const data = doc.data();
        regs.push({ id: doc.id, nome: data.nome });
      });
      setRegionaisDisponiveis(regs);
    }
    loadRegionais();
  }, [isAdminOrNucleo]);

  useEffect(() => {
    if (carregandoMaterias) {
      setCarregando(true);
      return undefined;
    }
    if (!user?.uid || !perfilAtivo) {
      setFeedPosts([]);
      setCarregando(false);
      setTemMaisPosts(false);
      return undefined;
    }
    let ativo = true;
    let cursor = null;
    let usarConsultaCompatibilidade = false;
    let bloqueado = false;
    let temMaisNaConsulta = true;
    const idsCarregados = new Set();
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
      setCarregando(false);
      setTemMaisPosts(false);
      return undefined;
    }

    const chaveCacheFeed = `feed:principal:${perfilAtivo}:${JSON.stringify({ unidades: [...unidadesPermitidasNormalizadas].sort(), inicio, fim })}`;
    feedCacheKeyRef.current = chaveCacheFeed;
    getCachedData(user.uid, chaveCacheFeed).then((record) => {
      if (!ativo || !record?.data?.length) return;
      setFeedPosts(record.data);
      setCarregando(false);
    }).catch((error) => console.warn("Não foi possível abrir o cache do Feed:", error));

    setFeedPosts([]);
    setPerfis(isProfessor ? { [user.uid]: { ...user, id: user.uid } } : {});
    setTemMaisPosts(true);
    setCarregando(true);
    setCarregandoMais(false);

    async function carregarProximaPagina() {
      if (!ativo || bloqueado || !temMaisNaConsulta) return;
      bloqueado = true;
      const primeiraPagina = !cursor;
      if (primeiraPagina) setCarregando(true);
      else setCarregandoMais(true);
      try {
        const filtros = isProfessor ? [where("professorUid", "==", user.uid)] : [];
        if (!usarConsultaCompatibilidade) {
          filtros.push(where("dataReal", ">=", inicio), where("dataReal", "<=", fim));
        }
        let consulta = query(collection(db, "checks"), ...filtros);
        if (cursor) consulta = query(consulta, startAfter(cursor), limit(POSTS_POR_LOTE));
        else consulta = query(consulta, limit(POSTS_POR_LOTE));
        let snapshot;
        try {
          snapshot = await getDocs(consulta);
        } catch (erroConsulta) {
          if (erroConsulta.code !== "failed-precondition" || usarConsultaCompatibilidade) throw erroConsulta;
          usarConsultaCompatibilidade = true;
          const filtrosCompatibilidade = isProfessor ? [where("professorUid", "==", user.uid)] : [];
          let consultaCompatibilidade = query(collection(db, "checks"), ...filtrosCompatibilidade);
          if (cursor) consultaCompatibilidade = query(consultaCompatibilidade, startAfter(cursor), limit(POSTS_POR_LOTE));
          else consultaCompatibilidade = query(consultaCompatibilidade, limit(POSTS_POR_LOTE));
          snapshot = await getDocs(consultaCompatibilidade);
        }
        if (!ativo) return;
        cursor = snapshot.docs.at(-1) || cursor;
        temMaisNaConsulta = snapshot.docs.length === POSTS_POR_LOTE;
        setTemMaisPosts(temMaisNaConsulta);

        const docsValidos = snapshot.docs.filter((item) => {
          if (idsCarregados.has(item.id)) return false;
          idsCarregados.add(item.id);
          const data = item.data();
          const dia = String(data.dataReal || "").slice(0, 10);
          return dia >= inicio && dia <= fim;
        });
        const uids = [...new Set(docsValidos.map((item) => item.data().professorUid).filter(Boolean))].slice(0, 30);
        const perfisPagina = {};
        if (isProfessor) perfisPagina[user.uid] = { ...user, id: user.uid };
        else if (uids.length) {
          const perfisSnap = await getDocs(query(collection(db, "users"), where(documentId(), "in", uids)));
          perfisSnap.forEach((perfilDoc) => { perfisPagina[perfilDoc.id] = { id: perfilDoc.id, ...perfilDoc.data() }; });
        }
        if (!ativo) return;
        setPerfis((atuais) => ({ ...atuais, ...perfisPagina }));

        const posts = [];
        docsValidos.forEach((documento) => {
          const data = documento.data();
          if (isProfessor && data.professorUid !== user.uid) return;
          const unidade = data.unidade || "Sem unidade";
          if ((isDirecao || isRegional) && !unidadesPermitidasNormalizadas.includes(normalizarTexto(unidade))) return;
          const dataHora = data.criadoEm?.toDate ? data.criadoEm.toDate() : data.dataHora ? new Date(data.dataHora) : data.dataReal ? new Date(`${data.dataReal}T12:00:00`) : new Date(0);
          const dataHoraValida = !Number.isNaN(dataHora.getTime());
          const nomeDisc = materiasPorChave[data.disciplina] || data.disciplina || "Disciplina";
          const perfil = perfisPagina[data.professorUid] || (isProfessor ? user : null);
          const nomeProf = perfil?.nome || data.professorEmail?.split("@")[0] || "Professor";
          posts.push({
            id: documento.id, tipo: data.tipo || "aula", professor: nomeProf, professorUid: data.professorUid || "", disciplina: nomeDisc, turma: data.serie || "",
            unidade, diaSemana: capitalizarDia(data.diaNome), dataReferencia: formatarDataReal(data.dataReal),
            status: data.status || "", justificativa: data.justificativa || "", decisaoJustificativa: data.decisaoJustificativa || "pendente", observacao: data.observacao || "",
            dataHoraObj: dataHoraValida ? dataHora : new Date(0), dataRealString: data.dataReal || "",
            dataHoraFormatada: dataHoraValida ? dataHora.toLocaleDateString("pt-BR") : "",
          });
        });
        setFeedPosts((atuais) => {
          const unidos = new Map(atuais.map((post) => [post.id, post]));
          posts.forEach((post) => unidos.set(post.id, post));
          return [...unidos.values()].sort((a, b) => b.dataHoraObj.getTime() - a.dataHoraObj.getTime());
        });
        salvarFeedRecente(user.uid, chaveCacheFeed, posts).catch((error) => console.warn("Não foi possível salvar o Feed no cache:", error));
      } catch (err) {
        console.error("Erro ao buscar página do feed:", err);
        if (ativo && primeiraPagina) setFeedPosts([]);
        if (ativo) setTemMaisPosts(false);
      } finally {
        bloqueado = false;
        if (ativo) {
          setCarregando(false);
          setCarregandoMais(false);
        }
      }
    }

    carregarMaisRef.current = carregarProximaPagina;
    carregarProximaPagina();
    return () => {
      ativo = false;
      carregarMaisRef.current = null;
    };
  }, [user?.uid, user?.nome, user?.unidade, perfilAtivo, unidadeFoco, unidadesEscopoKey, isAdminOrNucleo, isDirecao, isProfessor, isRegional, unidadesPermitidasNormalizadas, materiasPorChave, carregandoMaterias, filtroPeriodo, mesFiltro, dataInicioCustom, dataFimCustom]);

  const postsFiltrados = useMemo(() => {
    const base = mesFiltro instanceof Date ? mesFiltro : obterDataAtual();
    const inicioMesFiltro = new Date(base.getFullYear(), base.getMonth(), 1);
    const fimMesFiltro = new Date(base.getFullYear(), base.getMonth() + 1, 0);
    const inicioMesString = inicioMesFiltro.toISOString().split("T")[0];
    const fimMesString = fimMesFiltro.toISOString().split("T")[0];

    return feedPosts.filter((post) => {
      if (filtroFavoritos && !favoritos.includes(post.professorUid)) return false;
      if (filtroTipoFeed === "aula" && post.tipo !== "aula") return false;
      if (filtroTipoFeed === "justificativa" && post.tipo !== "justificativa") return false;

      const dataStr = post.dataRealString;
      if (filtroPeriodo === "mes" && (dataStr < inicioMesString || dataStr > fimMesString)) return false;
      if (filtroPeriodo === "anual" && !dataStr.startsWith(base.getFullYear().toString())) return false;
      if (filtroPeriodo === "custom") {
        const start = dataInicioCustom || "1970-01-01";
        const end = dataFimCustom || "2100-01-01";
        if (dataStr < start || dataStr > end) return false;
      }

      if (filtroUnidade.length > 0 && !filtroUnidade.some(u => normalizarTexto(u) === normalizarTexto(post.unidade))) return false;
      if (filtroRegional.length > 0) {
         // Lógica simplificada de regional (se o post tiver regional)
         // Normalmente posts não têm regional direto, mas se tiver, filtra aqui.
      }

      if (busca) {
        const termo = normalizarTexto(busca);
        if (!normalizarTexto(post.disciplina).includes(termo) &&
            !normalizarTexto(post.turma).includes(termo) &&
            !normalizarTexto(post.unidade).includes(termo) &&
            !normalizarTexto(post.professor).includes(termo)) return false;
      }
      return true;
    });
  }, [feedPosts, filtroTipoFeed, filtroPeriodo, mesFiltro, dataInicioCustom, dataFimCustom, busca, filtroUnidade, filtroRegional, filtroFavoritos, favoritos]);

  const postsPaginados = postsFiltrados;

  useEffect(() => {
    const elemento = sentinelaRef.current;
    if (!elemento || !temMaisPosts || carregando || carregandoMais) return undefined;
    const observer = new IntersectionObserver(([entrada]) => {
      if (entrada.isIntersecting) carregarMaisRef.current?.();
    }, { rootMargin: "500px" });
    observer.observe(elemento);
    return () => observer.disconnect();
  }, [temMaisPosts, carregando, carregandoMais, postsPaginados.length]);

  const toggleComentarios = (id) => setComentariosAbertos((prev) => ({ ...prev, [id]: !prev[id] }));

  return (
    <div className="w-full min-w-0 pb-20 min-h-screen relative">
      <FeedHeader
        user={user} busca={busca} setBusca={setBusca}
        onChat={onChat || chat.abrir} onFamily={onFamily}
        onProfileOpen={onProfileOpen}
        onDirects={onDirects}
        onReports={onReports}
        filtroTipoFeed={filtroTipoFeed} setFiltroTipoFeed={setFiltroTipoFeed}
        filtroPeriodo={filtroPeriodo} setFiltroPeriodo={setFiltroPeriodo}
        filtroUnidade={filtroUnidade} setFiltroUnidade={setFiltroUnidade}
        filtroRegional={filtroRegional} setFiltroRegional={setFiltroRegional}
        filtroFavoritos={filtroFavoritos} setFiltroFavoritos={setFiltroFavoritos}
        unidadesPermitidas={unidadesPermitidas}
        regionaisDisponiveis={regionaisDisponiveis}
      />

      <div className="mx-auto w-full max-w-3xl px-4 sm:px-6">
        <FeedList 
          carregando={carregando || (postsPaginados.length === 0 && temMaisPosts)}
          posts={postsPaginados} 
          comentariosAbertos={comentariosAbertos} 
          toggleComentarios={toggleComentarios} 
          user={user} 
          perfis={perfis}
          favoritos={favoritos}
          onToggleFavorito={alternarFavorito}
          onProfileOpen={onProfileOpen}
          podeDecidirJustificativa={isAdminOrNucleo || isDirecao}
          onDecidirJustificativa={decidirJustificativa}
        />

        {carregandoMais && <p className="py-5 text-center text-xs font-semibold text-gray-500">Carregando mais atividades...</p>}
        {temMaisPosts && <div ref={sentinelaRef} className="h-8" aria-hidden="true" />}
      </div>

      <ChatModal aberto={chat.aberto} onClose={chat.fechar} />
    </div>
  );
}
