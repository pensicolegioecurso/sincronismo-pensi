export default function AuthCard({ children, maxWidth = "max-w-[1000px]", pwaMode = false, compact = false }) {
  return (
    <div className={`relative z-10 w-full ${pwaMode ? "max-w-[460px] min-h-[100dvh] border-0 rounded-none shadow-none" : `${maxWidth} border-0 rounded-none shadow-none px-0 py-0 sm:border sm:border-gray-200 sm:rounded-[32px] sm:shadow-[0_20px_40px_-15px_rgba(0,0,0,0.05)] ${compact ? "sm:px-8 sm:py-6" : "sm:px-14 sm:py-14"}`} bg-white`}>
      
      {/* Bolinhas de navegador coloridas (macOS) */}
      {!pwaMode && <div className="absolute top-6 left-8 hidden items-center gap-2 sm:flex" aria-hidden="true">
        <span className="w-3 h-3 rounded-full bg-[#FF5F56] border border-[#E0443E]" />
        <span className="w-3 h-3 rounded-full bg-[#FFBD2E] border border-[#DEA123]" />
        <span className="w-3 h-3 rounded-full bg-[#27C93F] border border-[#1AAB29]" />
      </div>}

      {children}
    </div>
  );
}