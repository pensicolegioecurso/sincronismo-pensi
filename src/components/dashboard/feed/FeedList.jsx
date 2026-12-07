import { useState, useEffect, useCallback, useRef } from "react";
import {
  MessageSquare, CheckCircle2, Send, MapPin,
  User, AlertCircle, CalendarDays, Loader2,
} from "lucide-react";
import { addDoc, collection, getDocs, query, orderBy, limit, startAfter, serverTimestamp } from "firebase/firestore";
import { db } from "../../../services/firebase";
import { obterDataAtual } from "../../../config/dataAtual";
import { permitirAcaoLocal } from "../../../utils/actionRateLimit";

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

/* --- COMPONENTE DE SKELETON --- */
function SkeletonPost() {
  return (
    <div className="py-5 flex gap-3 w-full animate-pulse">
      {/* Avatar skeleton */}
      <div className="shrink-0">
        <div className="w-10 h-10 bg-gray-200 rounded-full"></div>
      </div>
      
      <div className="flex-1 min-w-0 space-y-3">
        {/* Nome e data skeleton */}
        <div className="flex items-center gap-2">
          <div className="h-4 bg-gray-200 rounded-md w-1/4"></div>
          <div className="h-3 bg-gray-200 rounded-md w-1/6"></div>
        </div>
        
        {/* Texto skeleton */}
        <div className="space-y-1.5">
          <div className="h-4 bg-gray-200 rounded-md w-3/4"></div>
          <div className="h-4 bg-gray-200 rounded-md w-1/2"></div>
        </div>

        {/* Card de aula skeleton */}
        <div className="rounded-2xl border border-gray-100 p-4 space-y-3 bg-gray-50/50">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 bg-gray-200 rounded-md"></div>
            <div className="h-3 bg-gray-200 rounded-md w-1/3"></div>
          </div>
          <div className="space-y-2 pt-2">
            <div className="h-3 bg-gray-200 rounded-md w-1/2"></div>
            <div className="h-3 bg-gray-200 rounded-md w-2/5"></div>
          </div>
        </div>
        
        {/* Botão skeleton */}
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 bg-gray-200 rounded-full"></div>
          <div className="h-3 bg-gray-200 rounded-md w-16"></div>
        </div>
      </div>
    </div>
  );
}

function ComentariosPost({ post, aberto, user }) {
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
      setErro("Nao foi possivel carregar os comentarios.");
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
    if (mensagem.length > 1000) { setErro("O comentario pode ter no maximo 1000 caracteres."); return; }
    if (!user?.uid) { setErro("Você precisa estar autenticado para comentar."); return; }
    if (!permitirAcaoLocal(`comment:${user.uid}`, 3000)) { setErro("Aguarde alguns segundos antes de comentar novamente."); return; }
    setEnviando(true); setErro("");
    try {
      const nome = String(user.nome || user.displayName || user.email?.split("@")[0] || "Usuario").slice(0, 100);
      const resultado = await addDoc(collection(db, "checks", post.id, "comentarios"), {
        texto: mensagem,
        autorUid: user.uid,
        autorNome: nome,
        criadoEm: serverTimestamp(),
      });
      const novoComentario = { texto: mensagem, autorUid: user.uid, autorNome: nome, criadoEm: new Date() };
      setComentarios((atuais) => [...atuais, { ...novoComentario, id: resultado.id }]);
      setTexto("");
    } catch (error) {
      console.error("Erro ao enviar comentário:", error);
      setErro("Não foi possível enviar o comentário. Tente novamente.");
    } finally { setEnviando(false); }
  }

  if (!aberto) return null;

  return (
    <div className="border-t border-gray-100 bg-gray-50/60 p-4 animate-fade-in w-full mt-3">
      <div ref={listaComentariosRef} className="space-y-3 mb-4 max-h-72 overflow-y-auto">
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
            <div className="w-8 h-8 shrink-0 bg-black text-white rounded-full flex items-center justify-center font-bold text-xs uppercase mt-1">
              {(comentario.autorNome || "U").charAt(0)}
            </div>
            <div className="flex-1 min-w-0 bg-white rounded-xl p-3">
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
            className="w-full bg-white border border-gray-200 rounded-full pl-4 pr-12 py-2.5 text-sm font-medium focus:outline-none focus:border-black placeholder:text-gray-400 transition-colors" />
          <button type="submit" disabled={!texto.trim() || enviando}
            className="absolute right-1 top-1/2 -translate-y-1/2 p-2 bg-black rounded-full hover:bg-gray-800 transition-all disabled:opacity-50 disabled:cursor-not-allowed">
            {enviando ? <Loader2 size={14} className="animate-spin text-white" /> : <Send size={14} className="text-white" />}
          </button>
        </div>
      </form>
    </div>
  );
}

function FeedPost({ post, comentariosAbertos, toggleComentarios, user, perfil, favorito, onToggleFavorito, onProfileOpen, podeDecidirJustificativa, onDecidirJustificativa }) {
  const aberto = !!comentariosAbertos[post.id];
  const inicialProf = post.professor ? post.professor.charAt(0).toUpperCase() : "P";
  const handle = `@${post.professor?.toLowerCase().replace(/\s/g, '') || 'user'}`;

  return (
    <article className="mb-3 relative flex w-full gap-3.5 overflow-hidden rounded-[24px] border border-white/60 bg-gradient-to-br from-white/80 via-white/50 to-white/20 px-4 py-4 shadow-[0_8px_32px_rgba(0,0,0,0.04),inset_0_1px_1px_rgba(255,255,255,0.8)] backdrop-blur-2xl transition-all hover:shadow-[0_8px_32px_rgba(0,0,0,0.08)] sm:px-5">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/80 to-transparent" />
      <div className="shrink-0">
        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-black text-sm font-semibold text-white">
          {inicialProf}
        </div>
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 gap-y-0.5 text-sm">
          <button type="button" onClick={() => perfil && onProfileOpen?.(perfil)} className="font-semibold text-gray-950 truncate hover:underline disabled:no-underline" disabled={!perfil}>
            {post.professor}
          </button>
          <span className="text-gray-500 truncate">{handle}</span>
          <span className="text-gray-300 text-xs">·</span>
          <span className="text-gray-500 shrink-0 text-xs">{post.dataHoraFormatada}</span>
        </div>

        <p className="mt-2 text-sm font-medium leading-6 text-gray-900 whitespace-pre-wrap break-words">
          {post.disciplina}{post.turma && ` · ${post.turma}`}
          {post.observacao && <><span className="font-normal text-gray-700">{"\n\n"}{post.observacao}</span></>}
        </p>

        <div className="mt-4 border-l-2 border-gray-200 pl-3.5">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500">
            <span className="inline-flex items-center gap-1.5"><MapPin size={14}/>{post.unidade}</span>
            <span className="inline-flex items-center gap-1.5"><CalendarDays size={14}/>{post.diaSemana}, {post.dataReferencia}</span>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${post.tipo === "justificativa" ? "text-amber-800" : "text-emerald-700"}`}>
              {post.tipo === "justificativa" ? <AlertCircle size={14}/> : <CheckCircle2 size={14}/>}
              {post.tipo === "justificativa" ? "Justificativa" : "Aula registrada"}
            </span>
            {post.tipo === "justificativa" && post.justificativa && <p className="w-full break-words text-sm leading-5 text-gray-700">{post.justificativa}</p>}
          </div>
        </div>

        <div className="flex flex-wrap items-center mt-3 gap-2">
          {post.tipo === "justificativa" && <div className="flex flex-wrap items-center gap-2"><span className={`text-xs font-medium ${post.decisaoJustificativa === "aprovada" ? "text-emerald-700" : post.decisaoJustificativa === "rejeitada" ? "text-rose-700" : "text-amber-800"}`}>{post.decisaoJustificativa === "aprovada" ? "Justificativa aceita" : post.decisaoJustificativa === "rejeitada" ? "Justificativa recusada · check pendente" : "Aguardando análise"}</span>{podeDecidirJustificativa && post.professorUid !== user?.uid && post.decisaoJustificativa !== "aprovada" && post.decisaoJustificativa !== "rejeitada" && <><button type="button" onClick={() => onDecidirJustificativa?.(post, "aprovada")} className="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100">Aceitar</button><button type="button" onClick={() => onDecidirJustificativa?.(post, "rejeitada")} className="rounded-lg bg-gray-100 px-3 py-2 text-xs font-semibold text-gray-700 transition hover:bg-rose-50 hover:text-rose-700">Recusar</button></>}</div>}
          {post.professorUid && post.professorUid !== user?.uid && (
            <button type="button" onClick={() => onToggleFavorito?.(post.professorUid)} className={`rounded-full px-3 py-2 text-xs font-bold transition ${favorito ? "bg-amber-100 text-amber-800" : "text-gray-500 hover:bg-gray-100"}`} aria-pressed={favorito}>
              {favorito ? "â˜… Favorito" : "â˜† Favoritar"}
            </button>
          )}
          <button onClick={() => toggleComentarios(post.id)} className="flex items-center gap-1.5 text-gray-500 hover:text-black transition group">
            <div className="p-2 rounded-full group-hover:bg-gray-100 transition"><MessageSquare size={18} /></div>
            <span className="text-xs font-bold">Comentar</span>
          </button>
        </div>

        <ComentariosPost post={{ id: post.id }} aberto={aberto} user={user} />
      </div>
    </article>
  );
}

export default function FeedList({ carregando, posts, comentariosAbertos, toggleComentarios, user, perfis = {}, favoritos = [], onToggleFavorito, onProfileOpen, podeDecidirJustificativa, onDecidirJustificativa }) {
  return (
    <div className="w-full space-y-3">
      {/* Substituído o Spinner pelo Skeleton */}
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
          perfil={perfis[post.professorUid]}
          favorito={favoritos.includes(post.professorUid)}
          onToggleFavorito={onToggleFavorito}
          onProfileOpen={onProfileOpen}
          podeDecidirJustificativa={podeDecidirJustificativa}
          onDecidirJustificativa={onDecidirJustificativa}
        />
      ))}
    </div>
  );
}
