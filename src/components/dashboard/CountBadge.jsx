export default function CountBadge({ count, compact = false, max = 99, className = "" }) {
  const quantidade = Number(count);
  if (!Number.isFinite(quantidade) || quantidade <= 0) return null;

  const texto = quantidade > max ? `${max}+` : quantidade;
  const dimensoes = compact
    ? "h-[18px] min-w-[18px] px-1 text-[9px]"
    : "h-5 min-w-5 px-1 text-[10px]";

  return (
    <span className={`inline-flex shrink-0 items-center justify-center rounded-full bg-rose-600 font-sans font-semibold leading-none tabular-nums text-white ${dimensoes} ${className}`}>
      {texto}
    </span>
  );
}
