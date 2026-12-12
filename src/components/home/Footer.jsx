import { useAuth } from "../../hooks/useAuth";
import logoPensi from "../../assets/logoPensi.png";

export default function Footer({ onLogin, onRegister }) {
  const { user } = useAuth();
  const currentYear = new Date().getFullYear();

  return (
    <footer className="w-full bg-[#0a0a0a] font-sans">
      <div className="max-w-[1000px] mx-auto px-4 sm:px-6 py-16 md:py-24">
        
        <div className="flex flex-col md:flex-row justify-between items-start gap-12 md:gap-24 mb-20">
          {/* Lado Esquerdo: Logo e Descrição */}
          <div className="max-w-[320px]">
            <img
              src={logoPensi}
              alt="Logo Pensi"
              className="h-8 w-auto object-contain mb-6 brightness-0 invert"
            />
            <p className="text-gray-400 text-sm leading-relaxed">
              Feito com dedicação para quem busca a sincronia perfeita. Simplifique a gestão pedagógica e concentre-se no que realmente importa: transformar a educação.
            </p>
          </div>

          {/* Lado Direito: Colunas de Links */}
          <div className="flex gap-16 md:gap-24 text-sm">
            <div>
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-5">
                Produto
              </p>
              <ul className="flex flex-col gap-3.5 font-medium text-gray-400">
                <li>
                  <a href="#como-funciona" className="hover:text-white transition-colors">
                    Como funciona
                  </a>
                </li>
                <li>
                  <a href="#app-download" className="hover:text-white transition-colors">
                    Aplicativo
                  </a>
                </li>
                <li>
                  <a href="#" className="hover:text-white transition-colors">
                    Preços
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-5">
                Ajuda
              </p>
              <ul className="flex flex-col gap-3.5 font-medium text-gray-400">
                <li>
                  <a href="#faq" className="hover:text-white transition-colors">
                    Perguntas frequentes
                  </a>
                </li>
                <li>
                  <a href="#" className="hover:text-white transition-colors">
                    Contato
                  </a>
                </li>
                <li>
                  <a href="#" className="hover:text-white transition-colors">
                    Suporte
                  </a>
                </li>
                <li>
                  <a href="mailto:faleconosco@pensi.com.br" className="hover:text-white transition-colors">
                    Privacidade e suporte
                  </a>
                </li>
              </ul>
            </div>
          </div>
        </div>

        {/* Rodapé Inferior */}
        <div className="border-t border-white/10 pt-8 flex flex-col md:flex-row justify-between items-center gap-4 text-xs text-gray-500 font-medium">
          <span>
            © {currentYear} Sincronismo Pensi. Todos os direitos reservados.
          </span>
          <span>
            Desenvolvido por <span className="text-gray-300">Silvia</span> · Versão 1.0
          </span>
        </div>
        <nav aria-label="Informações legais" className="mt-5 flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs font-medium text-gray-400 md:justify-end">
          <a href="/termos" className="hover:text-white transition-colors">Termos de Uso</a>
          <a href="/privacidade" className="hover:text-white transition-colors">Política de Privacidade</a>
        </nav>
        
      </div>
    </footer>
  );
}