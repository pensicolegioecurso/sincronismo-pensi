import { useRef, useState } from "react";
import * as XLSX from "xlsx";
import { collection, getDocs, limit, orderBy, query, startAfter, Timestamp, where } from "firebase/firestore";
import {
  ChevronLeft, ChevronRight, Download, Eye, EyeOff, Loader2, MessageSquareText, Printer, RefreshCw, Star,
} from "lucide-react";
import { db } from "../../services/firebase";
import { getCachedData, saveCachedData } from "../../services/cache/cacheService";
import { FEEDBACK_CATEGORIES, FEEDBACK_RATINGS, formatarDataFeedback, formatarUnidadeFeedback } from "./feedbackConfig";

const TAMANHO_PAGINA_AVALIACOES = 10;
const CACHE_REGISTROS_FEEDBACKS = "feedback:records:v1";

function escaparHTML(valor) {
  return String(valor ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[char]);
}

function valorDaNota(valor) {
  return Number(valor || 0).toLocaleString("pt-BR", { maximumFractionDigits: 1 });
}

function timestampFeedback(valor) {
  const data = valor instanceof Date
    ? valor
    : valor && typeof valor.toDate === "function"
      ? valor.toDate()
      : new Date(valor);
  return Number.isNaN(data.getTime()) ? 0 : data.getTime();
}

function tituloCargo(cargo) {
  return ({
    admin: "Admin",
    administrador: "Administrador",
    nucleo: "Núcleo",
    regional: "Regional",
    diretor: "Diretor",
    direcao: "Direção",
    coordenador: "Coordenador",
    professor: "Professor",
  })[String(cargo || "").toLowerCase()] || cargo || "Não informado";
}

function montarResumoFeedbacks(feedbacks) {
  const totaisPorCategoria = Object.fromEntries(FEEDBACK_CATEGORIES.map((categoria) => [categoria.id, 0]));
  const contagensPorCategoria = Object.fromEntries(FEEDBACK_CATEGORIES.map((categoria) => [
    categoria.id,
    Object.fromEntries(FEEDBACK_RATINGS.map((rating) => [rating, 0])),
  ]));

  feedbacks.forEach((feedback) => {
    FEEDBACK_CATEGORIES.forEach((categoria) => {
      const nota = Number(feedback.ratings?.[categoria.id] || 0);
      totaisPorCategoria[categoria.id] += nota;
      if (contagensPorCategoria[categoria.id][nota] !== undefined) {
        contagensPorCategoria[categoria.id][nota] += 1;
      }
    });
  });

  return { total: feedbacks.length, totaisPorCategoria, contagensPorCategoria };
}

function DistribuicaoNotas({ categoria, contagensPorNota }) {
  const contagens = FEEDBACK_RATINGS.map((rating) => ({
    rating,
    count: contagensPorNota[rating] || 0,
  }));
  const maiorContagem = Math.max(1, ...contagens.map((item) => item.count));

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-4">
      <h3 className="text-sm font-bold text-gray-900">{categoria.label}</h3>
      <div className="mt-4 grid grid-cols-10 gap-1.5">
        {contagens.map(({ rating, count }) => (
          <div key={rating} className="flex min-w-0 flex-col items-center">
            <span className="mb-1 text-[10px] font-semibold tabular-nums text-gray-500">{count}</span>
            <div className="flex h-16 w-full items-end rounded-t bg-gray-50">
              <div
                className="w-full rounded-t bg-amber-400 transition-[height]"
                style={{ height: `${count ? Math.max(8, (count / maiorContagem) * 100) : 0}%` }}
                title={`${valorDaNota(rating)} estrelas: ${count}`}
              />
            </div>
            <span className="mt-1 text-[9px] tabular-nums text-gray-500 sm:text-[10px]">{valorDaNota(rating)}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

export default function FeedbackManagement({ currentUser, onRate }) {
  const [resumoFeedbacks, setResumoFeedbacks] = useState(null);
  const [painelAberto, setPainelAberto] = useState(false);
  const [reviewsAbertas, setReviewsAbertas] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [exportError, setExportError] = useState("");
  const [paginasReviews, setPaginasReviews] = useState([]);
  const [paginaReview, setPaginaReview] = useState(0);
  const [loadingReviews, setLoadingReviews] = useState(false);
  const [errorReviews, setErrorReviews] = useState("");
  const feedbacksRef = useRef(null);
  const feedbacksRequestRef = useRef(null);

  function montarPaginasReviews(lista) {
    const paginas = [];
    for (let inicio = 0; inicio < lista.length; inicio += TAMANHO_PAGINA_AVALIACOES) {
      paginas.push({
        items: lista.slice(inicio, inicio + TAMANHO_PAGINA_AVALIACOES),
        cursor: null,
        hasNext: inicio + TAMANHO_PAGINA_AVALIACOES < lista.length,
      });
    }
    if (!paginas.length) paginas.push({ items: [], cursor: null, hasNext: false });
    return paginas;
  }

  async function carregarTodosFeedbacks({ atualizar = false } = {}) {
    if (!atualizar && feedbacksRef.current) return feedbacksRef.current;
    if (feedbacksRequestRef.current) return feedbacksRequestRef.current;

    const request = (async () => {
      const cached = currentUser?.uid
        ? await getCachedData(currentUser.uid, CACHE_REGISTROS_FEEDBACKS)
        : null;
      const registrosBase = Array.isArray(feedbacksRef.current)
        ? feedbacksRef.current
        : Array.isArray(cached?.data)
          ? cached.data
          : [];
      const maisRecente = registrosBase.reduce(
        (maior, item) => Math.max(maior, timestampFeedback(item.updatedAt)),
        0
      );
      const consulta = maisRecente
        ? query(
          collection(db, "system_feedback"),
          where("updatedAt", ">=", Timestamp.fromDate(new Date(maisRecente)))
        )
        : collection(db, "system_feedback");
      const snapshot = await getDocs(consulta);
      const registrosPorId = new Map(registrosBase.map((item) => [item.id, item]));
      snapshot.docs.forEach((item) => registrosPorId.set(item.id, { id: item.id, ...item.data() }));
      const lista = [...registrosPorId.values()].sort((a, b) =>
        timestampFeedback(b.updatedAt) - timestampFeedback(a.updatedAt) || a.id.localeCompare(b.id)
      );
      feedbacksRef.current = lista;
      setResumoFeedbacks(montarResumoFeedbacks(lista));
      if (currentUser?.uid) {
        await saveCachedData(currentUser.uid, CACHE_REGISTROS_FEEDBACKS, lista);
      }
      return lista;
    })();

    feedbacksRequestRef.current = request;
    try {
      return await request;
    } finally {
      if (feedbacksRequestRef.current === request) feedbacksRequestRef.current = null;
    }
  }

  async function carregarResumo() {
    setLoading(true);
    setError("");
    try {
      if (!Array.isArray(feedbacksRef.current) && currentUser?.uid) {
        const cached = await getCachedData(currentUser.uid, CACHE_REGISTROS_FEEDBACKS);
        if (Array.isArray(cached?.data)) {
          feedbacksRef.current = cached.data;
          setResumoFeedbacks(montarResumoFeedbacks(cached.data));
        }
      }
      await carregarTodosFeedbacks({ atualizar: true });
    } catch (loadError) {
      console.error("Erro ao carregar avaliações do sistema:", loadError);
      setError("Não foi possível carregar as avaliações.");
    } finally {
      setLoading(false);
    }
  }

  async function carregarPaginaReviews(indice, cursor = null) {
    setLoadingReviews(true);
    setErrorReviews("");
    try {
      const restricoes = [
        collection(db, "system_feedback"),
        orderBy("updatedAt", "desc"),
        ...(cursor ? [startAfter(cursor)] : []),
        limit(TAMANHO_PAGINA_AVALIACOES + 1),
      ];
      const snapshot = await getDocs(query(...restricoes));
      const documentosVisiveis = snapshot.docs.slice(0, TAMANHO_PAGINA_AVALIACOES);
      const pagina = {
        items: documentosVisiveis.map((item) => ({ id: item.id, ...item.data() })),
        cursor: documentosVisiveis[documentosVisiveis.length - 1] || null,
        hasNext: snapshot.docs.length > TAMANHO_PAGINA_AVALIACOES,
      };
      setPaginasReviews((atuais) => {
        const proximas = [...atuais];
        proximas[indice] = pagina;
        return proximas;
      });
      setPaginaReview(indice);
    } catch (loadError) {
      console.error("Erro ao carregar avaliações recebidas:", loadError);
      setErrorReviews("Não foi possível carregar esta página de avaliações.");
    } finally {
      setLoadingReviews(false);
    }
  }

  function alternarPainel() {
    const abrir = !painelAberto;
    setPainelAberto(abrir);
    if (abrir && !resumoFeedbacks) void carregarResumo();
  }

  function alternarReviews() {
    const abrir = !reviewsAbertas;
    setReviewsAbertas(abrir);
    if (abrir && !paginasReviews[0]) {
      if (feedbacksRef.current) {
        setPaginasReviews(montarPaginasReviews(feedbacksRef.current));
        setPaginaReview(0);
      } else {
        void carregarPaginaReviews(0);
      }
    }
  }

  function irParaPaginaReview(indice) {
    if (indice < 0 || loadingReviews) return;
    const paginaAtual = paginasReviews[paginaReview];
    if (!paginaAtual) return;
    if (paginasReviews[indice]) {
      setPaginaReview(indice);
      return;
    }
    if (indice === paginaReview + 1 && paginaAtual.hasNext) {
      void carregarPaginaReviews(indice, paginaAtual.cursor);
    }
  }

  const totaisPorCategoria = resumoFeedbacks?.totaisPorCategoria || {};

  async function baixarExcel() {
    setExportError("");
    try {
      const listaFeedbacks = await carregarTodosFeedbacks({ atualizar: true });
      const headers = [
        "Nome",
        "Unidade",
        "Cargo",
        ...FEEDBACK_CATEGORIES.map((category) => category.label),
        "Comentário",
        "Atualizado em",
      ];
      const rows = listaFeedbacks.map((item) => [
        item.userName || "Usuário",
        formatarUnidadeFeedback(item.unit),
        tituloCargo(item.role),
        ...FEEDBACK_CATEGORIES.map((category) => valorDaNota(item.ratings?.[category.id])),
        item.comment || "",
        formatarDataFeedback(item.updatedAt),
      ]);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([headers, ...rows]), "Avaliações");
      XLSX.writeFile(workbook, "feedback-sincronismo.xlsx");
    } catch (exportError) {
      console.error("Erro ao exportar avaliações para Excel:", exportError);
      setExportError("Não foi possível gerar o arquivo Excel.");
    }
  }

  async function baixarPDF() {
    setExportError("");
    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      setExportError("Permita a abertura de janelas para gerar o PDF.");
      return;
    }

    try {
      const listaFeedbacks = await carregarTodosFeedbacks({ atualizar: true });
      const linhas = listaFeedbacks.map((item) => {
        const notas = FEEDBACK_CATEGORIES.map((category) =>
          `<li><strong>${escaparHTML(category.label)}:</strong> ${escaparHTML(valorDaNota(item.ratings?.[category.id]))} / 5</li>`
        ).join("");
        return `<article><h2>${escaparHTML(item.userName || "Usuário")}</h2><p class="meta">${escaparHTML(formatarUnidadeFeedback(item.unit) || "Unidade não informada")} · ${escaparHTML(tituloCargo(item.role))} · ${escaparHTML(formatarDataFeedback(item.updatedAt))}</p><ul>${notas}</ul><p class="comment">${escaparHTML(item.comment || "Sem comentário escrito.")}</p></article>`;
      }).join("");
      printWindow.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Avaliações dos Sincronismos</title><style>body{font-family:Arial,sans-serif;color:#111;padding:28px}h1{font-size:24px;margin:0 0 8px}header{margin-bottom:24px}article{border:1px solid #ddd;border-radius:12px;padding:16px;margin:0 0 14px;break-inside:avoid}article h2{font-size:16px;margin:0 0 4px}.meta{color:#555;font-size:12px;margin:0 0 12px}ul{display:flex;flex-wrap:wrap;gap:8px 18px;list-style:none;padding:0;margin:0 0 10px}li{font-size:12px}.comment{font-size:13px;white-space:pre-wrap;margin:8px 0 0}@media print{body{padding:0}}</style></head><body><header><h1>Avaliações dos Sincronismos</h1><p>${listaFeedbacks.length} ${listaFeedbacks.length === 1 ? "avaliação" : "avaliações"}</p></header>${linhas || "<p>Nenhuma avaliação recebida.</p>"}</body></html>`);
      printWindow.document.close();
      printWindow.focus();
      printWindow.print();
    } catch (exportError) {
      printWindow.close();
      console.error("Erro ao carregar avaliações para o PDF:", exportError);
      setExportError("Não foi possível carregar as avaliações para gerar o PDF.");
    }
  }

  const totalFeedbacks = resumoFeedbacks?.total || 0;
  const mediaGeral = totalFeedbacks
    ? FEEDBACK_CATEGORIES.reduce((sum, category) => sum + totaisPorCategoria[category.id], 0) / (totalFeedbacks * FEEDBACK_CATEGORIES.length)
    : 0;
  const paginaAtualReviews = paginasReviews[paginaReview];

  return (
    <section className="mx-auto w-full max-w-[1200px] p-5 sm:p-8">
      <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-950">Avaliar os sincronismos</h1>
          <p className="mt-1 text-sm text-gray-500">Avaliações dos usuários para ajudar a melhorar o Sincronismo.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={baixarPDF} disabled={loading} aria-label="Baixar em PDF" title="Baixar em PDF" className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-gray-200 px-3 text-sm font-semibold text-gray-700 transition hover:bg-gray-50 disabled:opacity-50">
            <Printer size={16} /> Baixar em PDF
          </button>
          <button type="button" onClick={baixarExcel} disabled={loading} aria-label="Baixar em Excel" title="Baixar em Excel" className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-gray-950 px-3 text-sm font-semibold text-white transition hover:bg-gray-800 disabled:opacity-50">
            <Download size={16} /> Baixar em Excel
          </button>
        </div>
      </header>

      <div className="mb-6">
        <button type="button" onClick={onRate} className="flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-50 p-4 text-sm font-bold text-amber-800 transition hover:bg-amber-100">
          <MessageSquareText size={18} /> Avaliar ou atualizar os sincronismos
        </button>
      </div>
      {exportError && <p role="alert" className="mb-4 rounded-xl bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">{exportError}</p>}

      <section className="mb-8">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-gray-950">Painel de avaliação</h2>
            <p className="mt-1 text-sm text-gray-500">Resumo e distribuição das notas.</p>
          </div>
          <button type="button" onClick={alternarPainel} aria-expanded={painelAberto} className="inline-flex h-10 items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 text-sm font-semibold text-gray-700 transition hover:bg-gray-50">
            {painelAberto ? <EyeOff size={16} /> : <Eye size={16} />}
            {painelAberto ? "Ocultar painel" : "Mostrar painel"}
          </button>
        </div>
        {painelAberto && (
          <div>
            <div className="mb-3 flex justify-end">
              <button type="button" onClick={() => void carregarResumo()} disabled={loading} aria-label="Atualizar painel de avaliação" title="Atualizar painel" className="inline-flex h-9 items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 text-xs font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-50">
                <RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Atualizar
              </button>
            </div>
            {loading ? (
              <div className="flex min-h-32 items-center justify-center gap-2 text-sm text-gray-500">
                <Loader2 size={18} className="animate-spin" /> Carregando painel...
              </div>
            ) : error ? (
              <div role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">
                <p>{error}</p>
                <button type="button" onClick={() => void carregarResumo()} className="mt-2 font-semibold underline">Tentar novamente</button>
              </div>
            ) : resumoFeedbacks && (
              <>
                <div className="mb-4 grid gap-3 sm:grid-cols-2">
                  <div className="rounded-2xl border border-gray-200 bg-white p-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Avaliações</p>
                    <p className="mt-1 text-2xl font-bold text-gray-950">{totalFeedbacks}</p>
                  </div>
                  <div className="rounded-2xl border border-gray-200 bg-white p-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Média geral</p>
                    <p className="mt-1 flex items-center gap-2 text-2xl font-bold text-gray-950">
                      {valorDaNota(mediaGeral)} <Star size={20} className="fill-amber-400 text-amber-400" />
                    </p>
                  </div>
                </div>
                <div className="grid gap-3 lg:grid-cols-2">
                  {FEEDBACK_CATEGORIES.map((category) => (
                    <DistribuicaoNotas
                      key={category.id}
                      categoria={category}
                      contagensPorNota={resumoFeedbacks?.contagensPorCategoria?.[category.id] || {}}
                    />
                  ))}
                </div>
              </>
            )}
          </div>
        )}
      </section>

      <div className="mb-3 flex items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-gray-950">Avaliações recebidas</h2>
          <p className="mt-1 text-sm text-gray-500">Notas por categoria e comentários enviados pelos usuários.</p>
        </div>
        <button type="button" onClick={alternarReviews} aria-expanded={reviewsAbertas} className="inline-flex h-10 shrink-0 items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 text-sm font-semibold text-gray-700 transition hover:bg-gray-50">
          {reviewsAbertas ? <EyeOff size={16} /> : <Eye size={16} />}
          {reviewsAbertas ? "Ocultar reviews" : "Mostrar reviews"}
        </button>
      </div>

      {reviewsAbertas && (
        <div>
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs font-semibold text-gray-500">
              {paginaAtualReviews ? `Página ${paginaReview + 1} · ${paginaAtualReviews.items.length} registros` : "Lista paginada"}
            </span>
            <button type="button" onClick={() => {
              setPaginasReviews([]);
              setPaginaReview(0);
              void carregarPaginaReviews(0);
            }} disabled={loadingReviews} aria-label="Atualizar avaliações recebidas" title="Atualizar reviews" className="inline-flex h-9 items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 text-xs font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-50">
              <RefreshCw size={14} className={loadingReviews ? "animate-spin" : ""} /> Atualizar
            </button>
          </div>
          {loadingReviews ? (
            <div className="flex min-h-36 items-center justify-center gap-2 text-sm text-gray-500">
              <Loader2 size={18} className="animate-spin" /> Carregando avaliações...
            </div>
          ) : errorReviews ? (
            <div role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">
              <p>{errorReviews}</p>
              <button type="button" onClick={() => void carregarPaginaReviews(
                paginaReview,
                paginaReview === 0 ? null : paginasReviews[paginaReview - 1]?.cursor
              )} className="mt-2 font-semibold underline">Tentar novamente</button>
            </div>
          ) : paginaAtualReviews?.items.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-gray-300 bg-white px-5 py-12 text-center text-sm text-gray-500">Ainda não há avaliações.</p>
          ) : (
            <div className="space-y-3">
              {(paginaAtualReviews?.items || []).map((feedback) => (
                <article key={feedback.id} className="rounded-2xl border border-gray-200 bg-white p-5">
                  <header className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <h3 className="font-bold text-gray-950">{feedback.userName || "Usuário"}</h3>
                      <p className="mt-1 text-xs text-gray-500">
                        {formatarUnidadeFeedback(feedback.unit) || "Unidade não informada"} · {tituloCargo(feedback.role)}
                      </p>
                    </div>
                    <time className="text-xs text-gray-400">{formatarDataFeedback(feedback.updatedAt)}</time>
                  </header>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {FEEDBACK_CATEGORIES.map((category) => (
                      <span key={category.id} className="rounded-full bg-gray-50 px-3 py-1.5 text-xs font-medium text-gray-700">
                        {category.label}: <strong>{valorDaNota(feedback.ratings?.[category.id])}/5</strong>
                      </span>
                    ))}
                  </div>
                  <p className="mt-4 whitespace-pre-wrap text-sm leading-6 text-gray-700">
                    {feedback.comment || <span className="italic text-gray-400">Sem comentário escrito.</span>}
                  </p>
                </article>
              ))}
            </div>
          )}
          {paginaAtualReviews && (
            <div className="mt-4 flex items-center justify-center gap-3">
              <button type="button" onClick={() => irParaPaginaReview(paginaReview - 1)} disabled={paginaReview === 0 || loadingReviews} aria-label="Página anterior" className="inline-flex h-9 items-center gap-1 rounded-lg border border-gray-200 px-3 text-xs font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-40">
                <ChevronLeft size={15} /> Anterior
              </button>
              <span className="text-xs font-semibold text-gray-500">Página {paginaReview + 1}</span>
              <button type="button" onClick={() => irParaPaginaReview(paginaReview + 1)} disabled={!paginaAtualReviews.hasNext || loadingReviews} aria-label="Próxima página" className="inline-flex h-9 items-center gap-1 rounded-lg border border-gray-200 px-3 text-xs font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-40">
                Próxima <ChevronRight size={15} />
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
