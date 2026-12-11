import { useState } from "react";
import { ChevronDown, ArrowRight, Sparkles } from "lucide-react";

const perguntas = [
  { q: "Esqueci minha senha, como recuperar?", a: "Na tela de login, clique em 'Esqueci minha senha' e siga as instruções enviadas para o seu e-mail institucional." },
  { q: "Posso alterar meus dados cadastrais?", a: "Sim! Basta clicar no seu nome no topo da tela para acessar o seu perfil e atualizar telefone ou senha." },
  { q: "O que acontece se eu não der o check?", a: "O check é fundamental para o acompanhamento pedagógico. A ausência dele será registrada nos relatórios da direção." },
  { q: "Como funcionam os relatórios?", a: "Os relatórios são gerados automaticamente ao final de cada mês, consolidando todos os checks e observações feitas pelos professores." },
];

export default function FAQ({ onLogin }) {
  const [openIndex, setOpenIndex] = useState(null);

  return (
    <section id="faq" className="py-24 px-4 sm:px-6 bg-[#F9FAFB] font-sans flex flex-col items-center">
      
      <div className="w-full max-w-[1100px] mx-auto flex flex-col lg:flex-row gap-16 lg:gap-24 items-start">
        
        {/* Lado Esquerdo: Título e Botões */}
        <div className="w-full lg:w-5/12 flex flex-col items-start text-left lg:sticky lg:top-32">
          
          <h2 className="text-[clamp(2.5rem,4vw,3.5rem)] font-bold leading-[1.05] tracking-tight text-[#111] mb-6">
            Perguntas <br />
            frequentes.
          </h2>

          <p className="text-gray-500 text-base md:text-lg max-w-[320px] leading-relaxed mb-8">
            As principais estão aqui. Para o resto, pergunte abaixo ou acesse sua conta.
          </p>

          {/* Botões */}
          <div className="flex items-center gap-3">
            <button 
              onClick={onLogin}
              className="bg-[#111] text-white px-6 py-3 rounded-xl font-medium text-sm hover:bg-black transition-colors shadow-sm"
            >
              Entrar
            </button>
            <button 
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              className="bg-white border border-gray-200 text-gray-800 px-6 py-3 rounded-xl font-medium text-sm hover:bg-gray-50 transition-colors shadow-sm flex items-center gap-2"
            >
              Começar
              <ArrowRight size={16} className="text-gray-400" />
            </button>
          </div>
        </div>

        {/* Lado Direito: Acordeões + Campo de Pergunta */}
        <div className="w-full lg:w-7/12 flex flex-col gap-3">
          
          {/* Lista de Acordeões */}
          {perguntas.map((faq, i) => {
            const isOpen = openIndex === i;
            return (
              <div 
                key={i} 
                className="bg-gray-100 rounded-[20px] overflow-hidden transition-all duration-200"
              >
                <button
                  onClick={() => setOpenIndex(isOpen ? null : i)}
                  aria-expanded={isOpen}
                  className="w-full flex items-center justify-between gap-4 px-6 py-5 text-[15px] md:text-[16px] font-bold text-left text-[#111] hover:bg-gray-200/50 transition-colors"
                >
                  <span className="leading-snug pr-4">{faq.q}</span>
                  
                  {/* Botão redondo com chevron (Estilo Cal.com) */}
                  <div className={`shrink-0 w-8 h-8 rounded-full bg-white flex items-center justify-center shadow-sm transition-transform duration-300 ${isOpen ? "rotate-180" : ""}`}>
                    <ChevronDown size={18} className="text-gray-600" strokeWidth={2.5} />
                  </div>
                </button>
                
                <div 
                  className={`px-6 overflow-hidden transition-all duration-300 ease-in-out ${isOpen ? "max-h-40 pb-5 opacity-100" : "max-h-0 opacity-0"}`}
                >
                  <div className="text-[15px] text-gray-600 leading-relaxed pt-2">
                    {faq.a}
                  </div>
                </div>
              </div>
            );
          })}

          {/* Input de "Pergunte o que quiser" (Estilo Cal.com) */}
          <div className="mt-2 bg-gray-100 rounded-[20px] px-6 py-4 flex items-center justify-between cursor-text hover:bg-gray-200/50 transition-colors">
            <div className="flex items-center gap-3 text-gray-500 font-bold text-[15px] md:text-[16px]">
              <Sparkles size={18} className="text-gray-400" />
              Pergunte o que quiser
            </div>
            <div className="shrink-0 w-8 h-8 rounded-full bg-white flex items-center justify-center shadow-sm">
              <ArrowRight size={18} className="text-gray-600" strokeWidth={2.5} />
            </div>
          </div>

        </div>
      </div>
    </section>
  );
}