import { useState, useEffect, useCallback, useRef } from "react";
import {
  MessageSquare, CheckCircle2, CircleX, Send, MapPin,
  User, AlertCircle, CalendarDays, Loader2, Heart
} from "lucide-react";
import { collection, doc, getCountFromServer, getDocs, query, orderBy, limit, startAfter, serverTimestamp, writeBatch } from "firebase/firestore";
import { db } from "../../../services/firebase";
import { obterDataAtual } from "../../../config/dataAtual";
import { permitirAcaoLocal } from "../../../utils/actionRateLimit";
import { criarNotificacao } from "../../../services/activityNotifications";

function formatarHorario(timestamp) {
  if (!timestamp) return "";
  const data = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
  if (Number.isNaN(data.getTime())) return "";
  const diffMin = Math.floor((obterDataAtual() - data) / 60000);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHoras = Math.floor(diffMin / 60);
  if (diffHoras < 24) return `${diffHoras}h`;
  return data.toLocaleDateString("pt-BR");
}

/* --- SKELETON --- */
function SkeletonPost() {
  return (
    <div className="mb-4 overflow-hidden rounded-3xl border border-gray-200/80 bg-white p-5 shadow-sm animate-pulse">
      <div className="flex items-center gap-3 mb-4">
        <div className="w-11 h-11 bg-gray-200 rounded-full"></div>
        <div className="flex flex-col gap-2">
          <div className="h-4 bg-gray-200 rounded-md w-32"></div>
          <div className="h-3 bg-gray-200 rounded-md w-24"></div>
        </div>
      </div>
      <div className="space-y-2 mb-4">
        <div className="h-4 bg-gray-200 rounded-md w-3/4"></div>
        <div className="h-4 bg-gray-200 rounded-md w-1/2"></div>
      </div>
    </div>
  );
}

function ComentariosPost({ post, aberto, user, onComentarioEnviado }) {
  const TAMANHO_LOTE_COMENTARIOS = 20;
  const [comentarios, setComentarios] = useState([]);
  const [texto, setTexto] = useState("");
  const [carregandoComentarios, setCarregandoComentarios] = useState(false);
  const [temMaisComentarios, setTemMaisComentarios] = useState(true);
  const [comentariosCarregados, setComentariosCarregados] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const cursorComentariosRef = useRef(null);
  const carregamentoAtivoRef = useRef(false);
  const listaComentariosRef = useRef(null);
  const sentinelaComentariosRef = useRef(null);

  const carregarMaisComentarios = useCallback(async () => {
    if (!aberto || carregamentoAtivoRef.current || !temMaisComentarios) return;
    carregamentoAtivoRef.current = true;
    setCarregandoComentarios(true);
    try {
      const comentariosRef = collection(db, "checks", post.id, "comentarios");
      const restricoes = [orderBy("criadoEm", "asc"), limit(TAMANHO_LOTE_COMENTARIOS)];
      if (cursorComentariosRef.current) restricoes.splice(1, 0, startAfter(cursorComentariosRef.current));
      const snapshot = await getDocs(query(comentariosRef, ...restricoes));
      cursorComentariosRef.current = snapshot.docs.at(-1) || cursorComentariosRef.current;
      setTemMaisComentarios(snapshot.docs.length === TAMANHO_LOTE_COMENTARIOS);
      setComentarios((atuais) => {
        const novos = new Map(atuais.map((item) => [item.id, item]));
        snapshot.docs.forEach((item) => novos.set(item.id, { id: item.id, ...item.data() }));
        return [...novos.values()].sort((a, b) => {
          const dataA = a.criadoEm?.toMillis?.() ?? new Date(a.criadoEm || 0).getTime();
          const dataB = b.criadoEm?.toMillis?.() ?? new Date(b.criadoEm || 0).getTime();
          return dataA - dataB;
        });
      });
      setComentariosCarregados(true);
    } catch (error) {
      console.error("Erro ao carregar comentarios:", error);
      setErro("Não foi possível carregar os comentários.");
      setTemMaisComentarios(false);
    } finally {
      carregamentoAtivoRef.current = false;
      setCarregandoComentarios(false);
    }
  }, [aberto, post.id, temMaisComentarios]);

  useEffect(() => {
    if (aberto && !comentariosCarregados) carregarMaisComentarios();
  }, [aberto, comentariosCarregados, carregarMaisComentarios]);

  useEffect(() => {
    const raiz = listaComentariosRef.current;
    const sentinela = sentinelaComentariosRef.current;
    if (!aberto || !comentariosCarregados || !temMaisComentarios || carregandoComentarios || !raiz || !sentinela) return undefined;
    const observer = new IntersectionObserver(([entrada]) => {
      if (entrada.isIntersecting) carregarMaisComentarios();
    }, { root: raiz, rootMargin: "80px" });
    observer.observe(sentinela);
    return () => observer.disconnect();
  }, [aberto, comentariosCarregados, temMaisComentarios, carregandoComentarios, comentarios.length, carregarMaisComentarios]);

  async function enviarComentario(e) {
    e.preventDefault();
    const mensagem = texto.trim();
    if (!mensagem || enviando) return;
    if (mensagem.length > 1000) { setErro("O comentário pode ter no máximo 1000 caracteres."); return; }
    if (!user?.uid) { setErro("Você precisa estar autenticado para comentar."); return; }
    if (!permitirAcaoLocal(`comment:${user.uid}`, 3000)) { setErro("Aguarde alguns segundos antes de comentar novamente."); return; }
    setEnviando(true); setErro("");
    try {
      const nome = String(user.nome || user.displayName || user.email?.split("@")[0] || "Usuário").slice(0, 100);
      const comentarioRef = doc(collection(db, "checks", post.id, "comentarios"));
      const batch = writeBatch(db);
      batch.set(comentarioRef, {
        texto: mensagem,
        autorUid: user.uid,
        autorNome: nome,
        criadoEm: serverTimestamp(),
      });
      if (post.professorUid && post.professorUid !== user.uid) {
        const notificacao = criarNotificacao(post.professorUid, {
          type: "comment",
          title: "Novo comentário",
          message: `${nome} comentou na sua atividade: ${mensagem.slice(0, 140)}`,
          actorUid: user.uid,
          checkId: post.id,
          sourceId: comentarioRef.id,
        });
        if (notificacao) batch.set(notificacao.ref, notificacao.data);
      }
      await batch.commit();
      const novoComentario = { texto: mensagem, autorUid: user.uid, autorNome: nome, criadoEm: new Date() };
      setComentarios((atuais) => [...atuais, { ...novoComentario, id: comentarioRef.id }]);
      onComentarioEnviado?.();
      setTexto("");
    } catch (error) {
      console.error("Erro ao enviar comentário:", error);
      setErro("Não foi possível enviar o comentário. Tente novamente.");
    } finally { setEnviando(false); }
  }

  if (!aberto) return null;

  return (
    <div className="mt-4 border-t border-gray-200/60 pt-4 animate-fade-in w-full">
      <div ref={listaComentariosRef} className="space-y-4 mb-4 max-h-72 overflow-y-auto">
        {carregandoComentarios && (
          <div className="space-y-3 animate-pulse">
            <div className="flex gap-3">
              <div className="w-8 h-8 bg-gray-200 rounded-full"></div>
              <div className="flex-1 bg-white border border-gray-100 rounded-2xl p-3 h-16"></div>
            </div>
          </div>
        )}
        {comentariosCarregados && comentarios.length === 0 && (
          <p className="text-sm text-gray-400 italic py-2 text-center">Nenhum comentário ainda.</p>
        )}
        {comentarios.map((comentario) => (
          <div key={comentario.id} className="flex gap-3">
            <div className="w-8 h-8 shrink-0 bg-[#111] text-white rounded-full flex items-center justify-center font-bold text-xs uppercase mt-1">
              {(comentario.autorNome || "U").charAt(0)}
            </div>
            <div className="flex-1 min-w-0 bg-white rounded-xl p-3 shadow-sm border border-gray-100">
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-sm font-bold text-gray-900 truncate">{comentario.autorNome || "Usuário"}</span>
                <span className="text-[10px] text-gray-400 font-medium shrink-0">{formatarHorario(comentario.criadoEm)}</span>
              </div>
              <p className="text-sm text-gray-800 whitespace-pre-wrap break-words">{comentario.texto}</p>
            </div>
          </div>
        ))}
        {temMaisComentarios && comentarios.length > 0 && <div ref={sentinelaComentariosRef} className="h-2" aria-hidden="true" />}
        {carregandoComentarios && comentarios.length > 0 && <p className="py-2 text-center text-xs text-gray-400">Carregando mais comentários...</p>}
      </div>
      {erro && <p className="text-[11px] text-red-600 font-bold mb-2">{erro}</p>}
      
      <form onSubmit={enviarComentario} className="flex items-center gap-2 w-full mt-2">
        <div className="w-8 h-8 shrink-0 bg-gray-200 rounded-full flex items-center justify-center text-gray-500">
          <User size={16} />
        </div>
        <div className="relative flex-1">
          <input type="text" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Escreva uma resposta..." maxLength={1000} disabled={enviando}
            className="w-full bg-white border border-gray-200 rounded-full pl-4 pr-12 py-2.5 text-sm font-medium focus:outline-none focus:border-gray-400 transition-colors" />
          <button type="submit" disabled={!texto.trim() || enviando}
            className="absolute right-1 top-1/2 -translate-y-1/2 p-2 bg-[#111] rounded-full hover:bg-black transition-all disabled:opacity-50 disabled:cursor-not-allowed">
            {enviando ? <Loader2 size={14} className="animate-spin text-white" /> : <Send size={14} className="text-white" />}
          </button>
        </div>
      </form>
    </div>
  );
}

function FeedPost({ post, comentariosAbertos, toggleComentarios, user, favorito, onToggleFavorito, onProfileOpen, podeDecidirJustificativa, onDecidirJustificativa, onToggleCurtida }) {
  const aberto = !!comentariosAbertos[post.id];
  const curtido = Array.isArray(post.curtidoPor) && post.curtidoPor.includes(user?.uid);
  const [quantidadeComentarios, setQuantidadeComentarios] = useState(post.quantidadeComentarios || 0);
  const [contagemCarregada, setContagemCarregada] = useState(false);
  const inicialProf = post.professor ? post.professor.charAt(0).toUpperCase() : "P";
  const handle = `@${post.professor?.toLowerCase().replace(/\s/g, '') || 'user'}`;

  useEffect(() => {
    if (!aberto || contagemCarregada) return undefined;
    let ativo = true;
    getCountFromServer(collection(db, "checks", post.id, "comentarios"))
      .then((snapshot) => {
        if (ativo) {
          setQuantidadeComentarios(snapshot.data().count);
          setContagemCarregada(true);
        }
      })
      .catch((error) => console.error("Erro ao contar comentários:", error));
    return () => { ativo = false; };
  }, [aberto, contagemCarregada, post.id]);

  if (post.tipo?.startsWith("affiliation_")) {
    const aprovada = post.tipo === "affiliation_approved";
    return (
      <article id={`feed-post-${post.id}`} className={`flex items-start gap-3 rounded-2xl border bg-white p-5 shadow-sm sm:p-6 ${aprovada ? "border-emerald-100" : "border-rose-100"}`}>
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${aprovada ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>
          {aprovada ? <CheckCircle2 size={19} /> : <CircleX size={19} />}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold text-gray-900">{aprovada ? "Solicitação de vínculo aprovada" : "Solicitação de vínculo recusada"}</h2>
          <p className="mt-1 text-sm leading-relaxed text-gray-600">{post.observacao}</p>
          <p className="mt-2 text-xs text-gray-500">
            {post.actorName} · {post.dataHoraFormatada}
          </p>
        </div>
      </article>
    );
  }

  return (
    <article id={`feed-post-${post.id}`} className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6">
      {/* Topo */}
      <div className="mb-4 flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => onProfileOpen?.(post.professorUid)} disabled={!post.professorUid} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#111] text-base font-bold text-white">
            {inicialProf}
          </button>
          <div className="flex min-w-0 flex-col gap-0.5">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <button type="button" onClick={() => onProfileOpen?.(post.professorUid)} disabled={!post.professorUid} className="truncate text-sm font-semibold text-gray-800 hover:underline">
                {post.professor}
              </button>
              <span className="truncate text-xs font-medium text-gray-400">{handle}</span>
            </div>
            <span className="text-xs font-medium text-gray-400">{post.dataHoraFormatada}</span>
          </div>
        </div>
        {post.professorUid && (
          <button
            type="button"
            onClick={() => onToggleFavorito?.(post.professorUid)}
            aria-label={favorito ? "Remover professor dos favoritos" : "Favoritar professor"}
            className={`flex shrink-0 items-center gap-2 rounded-full border px-3 py-2 text-xs font-semibold transition-colors ${
              favorito
                ? "border-rose-200 bg-rose-50 text-rose-700"
                : "border-gray-200 bg-white text-gray-700 hover:border-gray-300 hover:bg-gray-50 hover:text-gray-950"
            }`}
          >
            <Heart size={15} className={favorito ? "fill-rose-500 text-rose-500" : ""} />
            <span className="hidden sm:inline">{favorito ? "Remover favorito" : "Favoritar"}</span>
          </button>
        )}
      </div>

      {/* Conteúdo Principal */}
      <div className="mb-4">
        <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-sm font-semibold text-gray-800">{post.disciplina}</span>
          {post.turma && (
            <>
              <span className="text-gray-300">/</span>
              <span className="text-sm font-medium text-gray-600">{post.turma}</span>
            </>
          )}
        </div>
        {post.observacao && <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-gray-700">{post.observacao}</p>}
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-medium text-gray-500">
        <span className="inline-flex items-center gap-1.5"><MapPin size={14} className="text-gray-400" /> {post.unidade}</span>
        <span className="inline-flex items-center gap-1.5"><CalendarDays size={14} className="text-gray-400" /> {post.diaSemana}, {post.dataReferencia}</span>
        <span className={`inline-flex items-center gap-1.5 font-semibold ${post.tipo === "justificativa" ? "text-amber-700" : "text-emerald-700"}`}>
          {post.tipo === "justificativa" ? <AlertCircle size={14} /> : <CheckCircle2 size={14} />}
          {post.tipo === "justificativa" ? "Justificativa" : "Aula registrada"}
        </span>
      </div>

      {post.tipo === "justificativa" && post.justificativa && (
        <p className="mb-3 border-l-2 border-amber-300 pl-3 text-sm leading-relaxed text-gray-600">{post.justificativa}</p>
      )}
      {post.tipo === "justificativa" && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className={`text-xs font-medium ${post.decisaoJustificativa === "aprovada" ? "text-emerald-700" : post.decisaoJustificativa === "rejeitada" ? "text-rose-700" : "text-amber-800"}`}>
            {post.decisaoJustificativa === "aprovada" ? "Justificativa aceita" : post.decisaoJustificativa === "rejeitada" ? "Justificativa recusada · check pendente" : "Aguardando análise"}
          </span>
          {podeDecidirJustificativa && post.professorUid !== user?.uid && post.decisaoJustificativa !== "aprovada" && post.decisaoJustificativa !== "rejeitada" && (
            <>
              <button type="button" onClick={() => onDecidirJustificativa?.(post, "aprovada")} className="rounded-full border border-emerald-200 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-50">Aceitar</button>
              <button type="button" onClick={() => onDecidirJustificativa?.(post, "rejeitada")} className="rounded-full border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-600 transition hover:bg-rose-50 hover:text-rose-700">Recusar</button>
            </>
          )}
        </div>
      )}

      {/* Rodapé: ações */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-gray-100 pt-3">
        <button type="button" onClick={() => onToggleCurtida?.(post)} aria-pressed={curtido} className={`flex items-center gap-2 text-xs font-medium transition-colors ${curtido ? "text-rose-600" : "text-gray-500 hover:text-rose-600"}`}>
          <Heart size={15} className={curtido ? "fill-rose-500" : ""} /> Curtir{post.curtidoPor?.length ? ` · ${post.curtidoPor.length}` : ""}
        </button>
        <button onClick={() => toggleComentarios(post.id)} className="flex items-center gap-2 text-xs font-medium text-gray-500 transition-colors hover:text-gray-900">
          <MessageSquare size={15} /> Comentar{quantidadeComentarios > 0 ? ` · ${quantidadeComentarios}` : ""}
        </button>
      </div>

      <ComentariosPost
        post={post}
        aberto={aberto}
        user={user}
        onComentarioEnviado={() => {
          setQuantidadeComentarios((atual) => atual + 1);
          setContagemCarregada(true);
        }}
      />
    </article>
  );
}

export default function FeedList({ carregando, posts, comentariosAbertos, toggleComentarios, user, favoritos = [], onToggleFavorito, onProfileOpen, podeDecidirJustificativa, onDecidirJustificativa, onToggleCurtida }) {
  return (
    <div className="w-full space-y-3">
      {carregando && (
        <div className="flex flex-col">
          <SkeletonPost />
          <SkeletonPost />
          <SkeletonPost />
        </div>
      )}
      
      {!carregando && posts.length === 0 && (
        <div className="py-16 text-center">
          <h3 className="text-base font-semibold text-gray-900">Nenhuma atividade encontrada</h3>
          <p className="text-sm text-gray-500 mt-1">Não há registros para exibir com esses filtros.</p>
        </div>
      )}
      
      {!carregando && posts.map((post) => (
        <FeedPost 
          key={post.id} 
          post={post} 
          comentariosAbertos={comentariosAbertos} 
          toggleComentarios={toggleComentarios} 
          user={user} 
          favorito={favoritos.includes(post.professorUid)}
          onToggleFavorito={onToggleFavorito}
          onProfileOpen={onProfileOpen}
          podeDecidirJustificativa={podeDecidirJustificativa}
          onDecidirJustificativa={onDecidirJustificativa}
          onToggleCurtida={onToggleCurtida}
        />
      ))}
    </div>
  );
}