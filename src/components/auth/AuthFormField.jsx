export default function AuthFormField({
  id, label, type = "text", value, onChange, placeholder, inputMode,
  icon: Icon, rightElement, required = false, className = "", compact = false,
}) {
  return (
    <div>
      {label && (
        <label htmlFor={id} className={`block font-semibold text-gray-700 ${compact ? "mb-1 text-xs" : "mb-2 text-[13px]"}`}>{label}</label>
      )}
      <div className="relative">
        {Icon && (
          <Icon className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" strokeWidth={2} />
        )}
        <input
          id={id} type={type} required={required} value={value}
          onChange={onChange} placeholder={placeholder} inputMode={inputMode}
          className={`w-full bg-white border border-gray-200 rounded-xl ${Icon ? "pl-11" : "pl-4"} ${rightElement ? "pr-12" : "pr-4"} ${compact ? "py-2.5 text-sm" : "py-3.5 text-[15px]"} text-[#111111] placeholder:text-gray-400 outline-none focus:border-[#111] focus:ring-1 focus:ring-[#111] transition-all duration-200 ${className}`}
        />
        {rightElement && <div className="absolute right-4 top-1/2 -translate-y-1/2">{rightElement}</div>}
      </div>
    </div>
  );
}