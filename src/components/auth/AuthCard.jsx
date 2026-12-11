export default function AuthCard({ children, maxWidth = "max-w-[1000px]" }) {
  return (
    <div className={`relative z-10 w-full ${maxWidth} bg-white border border-gray-200 rounded-[32px] shadow-[0_20px_40px_-15px_rgba(0,0,0,0.05)] px-8 py-10 sm:px-14 sm:py-14`}>
      
      {/* Bolinhas de navegador coloridas (macOS) */}
      <div className="absolute top-6 left-8 flex items-center gap-2" aria-hidden="true">
        <span className="w-3 h-3 rounded-full bg-[#FF5F56] border border-[#E0443E]" />
        <span className="w-3 h-3 rounded-full bg-[#FFBD2E] border border-[#DEA123]" />
        <span className="w-3 h-3 rounded-full bg-[#27C93F] border border-[#1AAB29]" />
      </div>

      {children}
    </div>
  );
}