import { Apple, Bot, ArrowUpRight } from "lucide-react";

export default function AppDownload() {
  return (
    <section id="app-download" className="py-24 px-4 sm:px-6 bg-[#F9FAFB] font-sans flex flex-col items-center">
      {/* Container com a mesma largura do HowItWorks */}
      <div className="w-full max-w-[1100px] mx-auto flex flex-col items-center text-center">
        
        {/* Título Centralizado - Tamanho 47px */}
        <h2 className="text-[55.8px] font-bold leading-[1.1] tracking-tight text-[#111] mb-4 max-w-[700px]">
          Seu planejamento, <br/>onde você estiver.
        </h2>

        {/* Subtítulo Centralizado - Tamanho 14px */}
        <p className="text-[14px] text-gray-500 max-w-[450px] leading-relaxed mb-10">
          O Sincronismo Pedagógico também estará no seu celular. Consulte suas aulas, acompanhe seu planejamento e registre seus checks.
        </p>

        {/* Botões Lado a Lado */}
        <div className="flex flex-col sm:flex-row gap-4 w-full justify-center max-w-[600px]">
          
          {/* Botão iOS */}
          <button className="group flex flex-1 items-center justify-between gap-4 bg-[#111] text-white px-6 py-4 rounded-2xl font-medium text-[15px] hover:bg-black transition-all shadow-md hover:shadow-lg cursor-not-allowed">
            <div className="flex items-center gap-4">
              <Apple size={24} className="shrink-0" />
              <div className="text-left">
                <p className="text-[10px] text-gray-400 font-semibold uppercase tracking-wider">Em breve para</p>
                <p className="text-base font-bold leading-tight">iOS </p>
              </div>
            </div>
            <ArrowUpRight size={20} className="text-white/40 shrink-0 group-hover:text-white/80 transition-colors" />
          </button>

          {/* Botão Android */}
          <button className="group flex flex-1 items-center justify-between gap-4 bg-white border border-gray-200 text-gray-800 px-6 py-4 rounded-2xl font-medium text-[15px] hover:bg-gray-50 transition-all shadow-sm hover:shadow-md cursor-not-allowed">
            <div className="flex items-center gap-4">
              <Bot size={24} className="shrink-0 text-gray-800" />
              <div className="text-left">
                <p className="text-[10px] text-gray-500 font-semibold uppercase tracking-wider">Em breve para</p>
                <p className="text-base font-bold leading-tight">ANDROID</p>
              </div>
            </div>
            <ArrowUpRight size={20} className="text-gray-400 shrink-0 group-hover:text-gray-800 transition-colors" />
          </button>

        </div>
      </div>
    </section>
  );
}