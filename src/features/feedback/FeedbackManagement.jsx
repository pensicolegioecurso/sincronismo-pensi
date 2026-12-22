import { useEffect, useMemo, useState } from "react";
import * as XLSX from "xlsx";
import { collection, onSnapshot, orderBy, query } from "firebase/firestore";
import { Download, Loader2, MessageSquareText, Printer, Star } from "lucide-react";
import { db } from "../../services/firebase";
import { FEEDBACK_CATEGORIES, FEEDBACK_RATINGS, formatarDataFeedback, formatarUnidadeFeedback } from "./feedbackConfig";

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

function DistribuicaoNotas({ categoria, feedbacks }) {
  const contagens = FEEDBACK_RATINGS.map((rating) => ({
    rating,
    count: feedbacks.filter((feedback) => Number(feedback.ratings?.[categoria.id]) === rating).length,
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

export default function FeedbackManagement({ onRate }) {
  const [feedbacks, setFeedbacks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [exportError, setExportError] = useState("");

  useEffect(() => onSnapshot(
    query(collection(db, "system_feedback"), orderBy("updatedAt", "desc")),
    (snapshot) => {
      setFeedbacks(snapshot.docs.map((item) => ({ id: item.id, ...item.data() })));
      setError("");
      setLoading(false);
    },
    (snapshotError) => {
      console.error("Erro ao carregar avaliações do sistema:", snapshotError);
      setError("Não foi possível carregar as avaliações.");
      setLoading(false);
    }
  ), []);

  const totaisPorCategoria = useMemo(() => Object.fromEntries(
    FEEDBACK_CATEGORIES.map((category) => [
      category.id,
      feedbacks.reduce((sum, item) => sum + Number(item.ratings?.[category.id] || 0), 0),
    ])
  ), [feedbacks]);

  function baixarExcel() {
    setExportError("");
    try {
      const headers = [
        "Nome",
        "Unidade",
        "Cargo",
        ...FEEDBACK_CATEGORIES.map((category) => category.label),
        "Comentário",
        "Atualizado em",
      ];
      const rows = feedbacks.map((item) => [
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

  function baixarPDF() {
    setExportError("");
    const linhas = feedbacks.map((item) => {
      const notas = FEEDBACK_CATEGORIES.map((category) =>
        `<li><strong>${escaparHTML(category.label)}:</strong> ${escaparHTML(valorDaNota(item.ratings?.[category.id]))} / 5</li>`
      ).join("");
      return `<article><h2>${escaparHTML(item.userName || "Usuário")}</h2><p class="meta">${escaparHTML(formatarUnidadeFeedback(item.unit) || "Unidade não informada")} · ${escaparHTML(tituloCargo(item.role))} · ${escaparHTML(formatarDataFeedback(item.updatedAt))}</p><ul>${notas}</ul><p class="comment">${escaparHTML(item.comment || "Sem comentário escrito.")}</p></article>`;
    }).join("");
    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      setExportError("Permita a abertura de janelas para gerar o PDF.");
      return;
    }

    printWindow.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Feedback do Sincronismo</title><style>body{font-family:Arial,sans-serif;color:#111;padding:28px}h1{font-size:24px;margin:0 0 8px}header{margin-bottom:24px}article{border:1px solid #ddd;border-radius:12px;padding:16px;margin:0 0 14px;break-inside:avoid}article h2{font-size:16px;margin:0 0 4px}.meta{color:#555;font-size:12px;margin:0 0 12px}ul{display:flex;flex-wrap:wrap;gap:8px 18px;list-style:none;padding:0;margin:0 0 10px}li{font-size:12px}.comment{font-size:13px;white-space:pre-wrap;margin:8px 0 0}@media print{body{padding:0}}</style></head><body><header><h1>Feedback do Sincronismo</h1><p>${feedbacks.length} ${feedbacks.length === 1 ? "avaliação" : "avaliações"}</p></header>${linhas || "<p>Nenhuma avaliação recebida.</p>"}</body></html>`);
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
  }

  const mediaGeral = feedbacks.length
    ? FEEDBACK_CATEGORIES.reduce((sum, category) => sum + totaisPorCategoria[category.id], 0) / (feedbacks.length * FEEDBACK_CATEGORIES.length)
    : 0;

  return (
    <section className="mx-auto w-full max-w-[1200px] p-5 sm:p-8">
      <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-950">Feedback do sistema</h1>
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

      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-gray-200 bg-white p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Avaliações</p>
          <p className="mt-1 text-2xl font-bold text-gray-950">{feedbacks.length}</p>
        </div>
        <div className="rounded-2xl border border-gray-200 bg-white p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Média geral</p>
          <p className="mt-1 flex items-center gap-2 text-2xl font-bold text-gray-950">
            {valorDaNota(mediaGeral)} <Star size={20} className="fill-amber-400 text-amber-400" />
          </p>
        </div>
        <button type="button" onClick={onRate} className="flex items-center justify-center gap-2 rounded-2xl bg-amber-50 p-4 text-sm font-bold text-amber-800 transition hover:bg-amber-100">
          <MessageSquareText size={18} /> Dar ou atualizar meu feedback
        </button>
      </div>

      {exportError && <p role="alert" className="mb-4 rounded-xl bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">{exportError}</p>}
      {error && <p role="alert" className="mb-4 rounded-xl bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">{error}</p>}

      <h2 className="mb-3 text-lg font-bold text-gray-950">Distribuição das notas</h2>
      <div className="mb-8 grid gap-3 lg:grid-cols-2">
        {FEEDBACK_CATEGORIES.map((category) => <DistribuicaoNotas key={category.id} categoria={category} feedbacks={feedbacks} />)}
      </div>

      <div className="mb-3 flex items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-gray-950">Avaliações recebidas</h2>
          <p className="mt-1 text-sm text-gray-500">Notas por categoria e comentários enviados pelos usuários.</p>
        </div>
        <span className="text-xs font-semibold text-gray-500">{feedbacks.length} registros</span>
      </div>

      {loading ? (
        <div className="flex min-h-36 items-center justify-center gap-2 text-sm text-gray-500">
          <Loader2 size={18} className="animate-spin" /> Carregando avaliações...
        </div>
      ) : feedbacks.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-gray-300 bg-white px-5 py-12 text-center text-sm text-gray-500">Ainda não há avaliações.</p>
      ) : (
        <div className="space-y-3">
          {feedbacks.map((feedback) => (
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
    </section>
  );
}
