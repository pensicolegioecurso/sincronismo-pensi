import { useState, useEffect } from "react";
import { useAuth } from "../../hooks/useAuth";
import logoPensi from "../../assets/LogoEscuro.png";
import { Menu, X, ChevronDown } from "lucide-react";

export default function Header({
  onReports,
  onAdmin,
  onProfile,
  onLogin,
  onRegister,
  publicView = false,
}) {
  const { user, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const mostrarComoVisitante = !user || publicView;

  useEffect(() => {
    document.body.style.overflow = menuOpen ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [menuOpen]);

  const scrollToSection = (id) => {
    setMenuOpen(false);
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <>
      {/* Nav com Liquid Glass e Fundo Cinza */}
      <nav className="fixed top-4 left-0 right-0 z-50 flex justify-center px-4">
        {/* max-w-[1100px] para alinhar perfeitamente com o Hero e HowItWorks */}
        <div className="w-full max-w-[1100px] bg-white backdrop-blur-xl border border-gray-200/50 shadow-[0_8px_32px_rgba(0,0,0,0.06)] rounded-2xl px-6 h-[72px] flex items-center transition-all">
          
          {/* Esquerda: Logo */}
          <div className="flex items-center gap-2 cursor-pointer" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}>
            <img src={logoPensi} alt="Logo Pensi" className="h-7 w-auto object-contain" />
          </div>

          {/* Links Desktop, próximos ao logo */}
          <div className="hidden md:flex items-center gap-1 ml-6 text-[14px] font-medium text-gray-700">
            {mostrarComoVisitante ? (
              <>
                <button onClick={() => scrollToSection("como-funciona")} className="px-4 py-2 rounded-full hover:bg-gray-300/50 hover:text-black transition-colors">
                  Como funciona
                </button>
               
                <button onClick={() => scrollToSection("app-download")} className="px-4 py-2 rounded-full hover:bg-gray-300/50 hover:text-black transition-colors">
                  Baixar aplicativo
                </button>
                <button onClick={() => scrollToSection("faq")} className="px-4 py-2 rounded-full hover:bg-gray-300/50 hover:text-black transition-colors flex items-center gap-1">
                  FAQ 
                </button>
              </>
            ) : (
              <>
                <button onClick={onReports} className="px-4 py-2 rounded-full hover:bg-gray-300/50 hover:text-black transition-colors">Relatórios</button>
                {user?.cargo === "admin" && (
                  <button onClick={onAdmin} className="px-4 py-2 rounded-full hover:bg-gray-300/50 hover:text-black transition-colors">Admin</button>
                )}
              </>
            )}
          </div>

          {/* Direita: Ações */}
          <div className="hidden md:flex items-center gap-4 ml-auto text-[14px] font-medium">
            {mostrarComoVisitante ? (
              <>
          
                <button
                  onClick={onLogin}
                  className="border border-gray-300 bg-white/60 px-5 py-2.5 rounded-xl text-gray-800 hover:bg-white hover:text-black transition-colors"
                >
                  Entrar
                </button>
                <button
                  onClick={onRegister}
                  className="bg-[#111] text-white px-5 py-2.5 rounded-xl hover:bg-black transition-colors shadow-sm"
                >
                  Comece
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={onProfile}
                  className="text-gray-700 hover:text-black transition-colors"
                >
                  {user.nome?.split(" ")[0]}
                </button>
                <button
                  onClick={logout}
                  className="bg-[#111] text-white px-5 py-2.5 rounded-xl hover:bg-black transition-colors shadow-sm"
                >
                  Sair
                </button>
              </>
            )}
          </div>

          {/* Hambúrguer mobile */}
          <button
            className="md:hidden p-2 ml-auto text-gray-900"
            onClick={() => setMenuOpen(!menuOpen)}
          >
            {menuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>
        </div>
      </nav>

      {menuOpen && (
        <button
          type="button"
          aria-label="Fechar menu"
          onClick={() => setMenuOpen(false)}
          className="md:hidden fixed inset-0 z-30 bg-black/20 backdrop-blur-[2px]"
        />
      )}

      {/* Menu mobile */}
      <div
        className={`md:hidden fixed inset-y-0 right-0 z-50 flex h-dvh w-[min(88vw,360px)] flex-col items-stretch gap-2 overflow-y-auto rounded-l-[28px] border-l border-gray-100 bg-white px-6 pb-[max(24px,env(safe-area-inset-bottom))] pt-[max(24px,env(safe-area-inset-top))] font-sans shadow-[-12px_0_40px_rgba(0,0,0,0.12)] transition-transform duration-300 ${
          menuOpen ? "translate-x-0 pointer-events-auto" : "translate-x-full pointer-events-none"
        }`}
      >
        <button
          type="button"
          onClick={() => setMenuOpen(false)}
          aria-label="Fechar menu"
          className="relative z-50 mb-4 ml-auto flex h-9 w-9 items-center justify-center rounded-full bg-gray-100 text-gray-700"
        >
          <X className="h-5 w-5" />
        </button>
        {mostrarComoVisitante ? (
          <>
            <button onClick={() => scrollToSection("como-funciona")} className="rounded-xl px-4 py-3 text-left text-base font-semibold text-gray-900 hover:bg-gray-50">Como funciona</button>
            <button onClick={() => scrollToSection("app-download")} className="rounded-xl px-4 py-3 text-left text-base font-semibold text-gray-900 hover:bg-gray-50">Baixar aplicativo</button>
            <button onClick={() => scrollToSection("faq")} className="rounded-xl px-4 py-3 text-left text-base font-semibold text-gray-900 hover:bg-gray-50">FAQ</button>
            <hr className="my-2 border-gray-100" />
            <button onClick={() => { setMenuOpen(false); onLogin(); }} className="rounded-xl border border-gray-300 px-5 py-3 text-center text-sm font-semibold text-gray-900">Entrar</button>
            <button onClick={() => { setMenuOpen(false); onRegister(); }} className="mt-2 rounded-xl bg-[#0f172a] px-5 py-3 text-center text-sm font-semibold text-white">Começar grátis</button>
          </>
        ) : (
          <>
             <button onClick={() => { setMenuOpen(false); onReports(); }} className="rounded-xl px-4 py-3 text-left text-base font-semibold text-gray-900 hover:bg-gray-50">Relatórios</button>
             {user?.cargo === "admin" && (
               <button onClick={() => { setMenuOpen(false); onAdmin(); }} className="rounded-xl px-4 py-3 text-left text-base font-semibold text-gray-900 hover:bg-gray-50">Painel Admin</button>
             )}
             <button onClick={() => { setMenuOpen(false); onProfile(); }} className="rounded-xl px-4 py-3 text-left text-base font-semibold text-gray-900 hover:bg-gray-50">Meu Perfil</button>
             <button onClick={() => { setMenuOpen(false); logout(); }} className="mt-4 px-9 py-4 rounded-xl bg-red-50 text-red-600 font-bold text-lg">Sair da conta</button>
          </>
        )}
      </div>
    </>
  );
}