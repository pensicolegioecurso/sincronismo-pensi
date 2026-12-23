export default function AuthDivider({ label = "ou e-mail", compact = false }) {
  return (
    <div className={`flex items-center gap-4 ${compact ? "mb-3 mt-1" : "mb-6 mt-2"}`}>
      <div className="flex-1 h-[1px] bg-gray-200" />
      <span className="text-[12px] font-semibold text-gray-400 uppercase tracking-wider">{label}</span>
      <div className="flex-1 h-[1px] bg-gray-200" />
    </div>
  );
}