export default function AuthLegalLinks({ compact = false }) {
  return (
    <nav
      aria-label="Informações legais"
      className={`flex flex-wrap justify-center gap-x-4 gap-y-2 border-t border-gray-100 text-[11px] font-medium text-gray-500 ${compact ? "mt-4 pt-3" : "mt-8 pt-5"}`}
    >
      <a
        href="/termos"
        target="_blank"
        rel="noreferrer"
        className="hover:text-[#111111] hover:underline"
      >
        Termos de Uso
      </a>
      <span aria-hidden="true" className="text-gray-300">•</span>
      <a
        href="/privacidade"
        target="_blank"
        rel="noreferrer"
        className="hover:text-[#111111] hover:underline"
      >
        Política de Privacidade
      </a>
    </nav>
  );
}
