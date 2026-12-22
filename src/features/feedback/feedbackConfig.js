export const FEEDBACK_CATEGORIES = [
  { id: "layout", label: "Layout e visual" },
  { id: "usabilidade", label: "Facilidade de uso" },
  { id: "funcionalidades", label: "Funcionalidades" },
  { id: "desempenho", label: "Desempenho e velocidade" },
  { id: "estabilidade", label: "O app funciona como esperado" },
  { id: "experiencia", label: "Experiência geral" },
];

export const FEEDBACK_RATINGS = Array.from({ length: 10 }, (_, index) => (index + 1) / 2);

export function obterDataConviteFeedback(termosAceitosEm) {
  const aceitoEm = typeof termosAceitosEm?.toDate === "function"
    ? termosAceitosEm.toDate()
    : termosAceitosEm instanceof Date
      ? new Date(termosAceitosEm)
      : new Date(termosAceitosEm);
  if (Number.isNaN(aceitoEm.getTime())) return null;

  const dia = aceitoEm.getDate();
  const convite = new Date(aceitoEm);
  convite.setDate(1);
  convite.setMonth(convite.getMonth() + 1);
  const ultimoDiaDoMes = new Date(convite.getFullYear(), convite.getMonth() + 1, 0).getDate();
  convite.setDate(Math.min(dia, ultimoDiaDoMes));
  return convite;
}

export function formatarUnidadeFeedback(unidade) {
  if (Array.isArray(unidade)) return unidade.filter(Boolean).join(", ");
  return String(unidade || "").trim();
}

export function formatarDataFeedback(timestamp) {
  const data = typeof timestamp?.toDate === "function"
    ? timestamp.toDate()
    : timestamp instanceof Date
      ? timestamp
      : timestamp
        ? new Date(timestamp)
        : null;
  return data && !Number.isNaN(data.getTime())
    ? data.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })
    : "Data indisponível";
}
