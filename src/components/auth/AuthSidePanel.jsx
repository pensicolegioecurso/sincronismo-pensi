import { LogIn } from "lucide-react";

export default function AuthSidePanel({ title, description }) {
  return (
    <div className="flex flex-col items-center text-center lg:items-end lg:text-right lg:self-start lg:pt-2">
      
      {/* Ícone Solto Acima */}
      <div className="mb-4 sm:mb-6">
        <LogIn className="w-8 h-8 sm:w-10 sm:h-10 lg:w-12 lg:h-12 text-[#111111]" strokeWidth={2.5} />
      </div>

      {/* Bloco do Título */}
      <div className="flex flex-col items-center lg:items-end mb-4 sm:mb-6 lg:mb-8">
        
        {/* Linha 1: Acesse */}
        <div>
          <h1 className="text-[40px] sm:text-[48px] font-black tracking-[-0.04em] leading-[0.9] text-[#111111] uppercase">
            Acesse
          </h1>
        </div>

        {/* Linha 2: Sua conta (Destacado) */}
        <h1 className="mt-2 text-[40px] sm:text-[48px] font-black tracking-[-0.04em] leading-[0.9] text-[#111111] uppercase">
          sua conta.
        </h1>

      </div>

      <p className="text-[13px] sm:text-[15px] lg:text-[16px] font-medium leading-relaxed text-gray-500 max-w-[320px]">
        {description}
      </p>
    </div>
  );
}