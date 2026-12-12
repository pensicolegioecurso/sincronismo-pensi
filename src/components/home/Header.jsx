import { useState, useEffect } from "react";
import { useAuth } from "../../hooks/useAuth";
import logoPensi from "../../assets/LogoEscuro.jpg";
import { Menu, X, ChevronDown } from "lucide-react";
import BottomSheetHandle from "../dashboard/BottomSheetHandle";

export default function Header({ onReports, onAdmin, onProfile, publicView = false }) {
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
        <div className="w-full max-w-[1100px] bg-gray-200/70 backdrop-blur-xl border border-gray-300/40 shadow-[0_8px_32px_rgba(0,0,0,0.06)] rounded-2xl px-6 h-[72px] flex items-center justify-between transition-all">
          
          {/* Esquerda: Logo */}
          <div className="flex items-center gap-2 cursor-pointer" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}>
            <img src={logoPensi} alt="Logo Pensi" className="h-7 w-auto object-contain" />
          </div>

          {/* Centro: Links Desktop (Nomes reais das seções) */}
          <div className="hidden md:flex items-center gap-1 text-[14px] font-medium text-gray-700">
            {mostrarComoVisitante ? (
              <>
                <button onClick={() => scrollToSection("como-funciona")} className="px-4 py-2 rounded-full hover:bg-gray-300/50 hover:text-black transition-colors">
                  Como funciona
                </button>
                <button onClick={() => scrollToSection("recursos")} className="px-4 py-2 rounded-full hover:bg-gray-300/50 hover:text-black transition-colors">
                  Recursos
                </button>
                <button onClick={() => scrollToSection("para-quem")} className="px-4 py-2 rounded-full hover:bg-gray-300/50 hover:text-black transition-colors">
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
          <div className="hidden md:flex items-center gap-4 text-[14px] font-medium">
            {mostrarComoVisitante ? (
              <>
                <button className="flex items-center gap-2 px-4 py-2 hover:text-black transition-colors group text-gray-700">
                  <span className="flex -space-x-2">
                    <div className="w-6 h-6 rounded-full bg-gray-300 border-2 border-gray-200 flex items-center justify-center text-[10px] text-gray-600">A</div>
                    <div className="w-6 h-6 rounded-full bg-gray-400 border-2 border-gray-200 flex items-center justify-center text-[10px] text-gray-700">B</div>
                  </span>
                  Outras pessoas já estão usando!
                </button>
                <button
                  onClick={() => scrollToSection("login")}
                  className="text-gray-700 hover:text-black transition-colors"
                >
                  Entrar
                </button>
                <button
                  onClick={() => scrollToSection("app-download")}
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
            className="md:hidden p-2 text-gray-900"
            onClick={() => setMenuOpen(!menuOpen)}
          >
            {menuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>
        </div>
      </nav>

      {/* Menu mobile */}
      <div
        className={`md:hidden fixed inset-x-0 bottom-0 z-40 mx-auto flex max-h-[82dvh] w-full max-w-xl flex-col items-stretch gap-2 overflow-y-auto rounded-t-[28px] border border-gray-100 bg-white px-6 pb-[max(24px,env(safe-area-inset-bottom))] font-sans shadow-[0_-12px_40px_rgba(0,0,0,0.12)] transition-transform duration-300 ${
          menuOpen ? "translate-y-0 pointer-events-auto" : "translate-y-full pointer-events-none"
        }`}
      >
        <BottomSheetHandle onClose={() => setMenuOpen(false)} />
        {mostrarComoVisitante ? (
          <>
            <button onClick={() => scrollToSection("como-funciona")} className="rounded-xl px-4 py-3 text-left text-base font-semibold text-gray-900 hover:bg-gray-50">Como funciona</button>
            <button onClick={() => scrollToSection("recursos")} className="rounded-xl px-4 py-3 text-left text-base font-semibold text-gray-900 hover:bg-gray-50">Recursos</button>
            <button onClick={() => scrollToSection("para-quem")} className="rounded-xl px-4 py-3 text-left text-base font-semibold text-gray-900 hover:bg-gray-50">Para quem é</button>
            <button onClick={() => scrollToSection("faq")} className="rounded-xl px-4 py-3 text-left text-base font-semibold text-gray-900 hover:bg-gray-50">FAQ</button>
            <hr className="my-2 border-gray-100" />
            <button onClick={() => scrollToSection("login")} className="rounded-xl border border-gray-300 px-5 py-3 text-center text-sm font-semibold text-gray-900">Entrar</button>
            <button className="mt-2 rounded-xl bg-[#0f172a] px-5 py-3 text-center text-sm font-semibold text-white">Começar grátis</button>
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