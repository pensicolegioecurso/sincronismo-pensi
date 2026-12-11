import { ChevronLeft, ChevronRight } from "lucide-react";

export default function FeedPagination({ paginaAtual, setPaginaAtual, totalPaginas }) {
  if (totalPaginas <= 1) return null;

  return (
    <div className="mt-8 flex items-center justify-between border-t border-gray-200 pt-6">
      
      {/* Contador de Páginas */}
      <span className="text-[13px] font-medium text-gray-500">
        Página <span className="text-gray-900 font-bold">{paginaAtual}</span> de {totalPaginas}
      </span>

      {/* Botões */}
      <div className="flex items-center gap-2">
        <button 
          onClick={() => setPaginaAtual((p) => Math.max(1, p - 1))} 
          disabled={paginaAtual === 1}
          className="flex h-9 items-center justify-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 text-[13px] font-semibold text-gray-700 transition hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed shadow-sm"
        >
          <ChevronLeft size={16} /> Anterior
        </button>
        <button 
          onClick={() => setPaginaAtual((p) => Math.min(totalPaginas, p + 1))} 
          disabled={paginaAtual === totalPaginas}
          className="flex h-9 items-center justify-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 text-[13px] font-semibold text-gray-700 transition hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed shadow-sm"
        >
          Próxima <ChevronRight size={16} />
        </button>
      </div>
    </div>
  );
}