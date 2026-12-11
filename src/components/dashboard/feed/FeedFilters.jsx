import { Filter, ChevronDown, Check } from "lucide-react";

export default function FeedFilters({
  filtroTipoFeed, setFiltroTipoFeed,
  isFilterOpen, setIsFilterOpen, filterRef,
}) {
  const getLabel = () => {
    if (filtroTipoFeed === "aula") return "Aulas";
    if (filtroTipoFeed === "justificativa") return "Justificativas";
    return "Tudo";
  };

  return (
    <div className="flex items-center gap-2 py-3 px-4 mb-2" ref={filterRef}>
      <div className="relative">
        <button 
          onClick={() => setIsFilterOpen(!isFilterOpen)}
          className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-[13px] font-semibold transition-all border ${
            isFilterOpen 
              ? "bg-gray-100 border-gray-300 text-gray-900" 
              : "bg-white border-gray-200 hover:bg-gray-50 text-gray-600 hover:text-gray-900 shadow-sm"
          }`}
        >
          <Filter size={14} className={filtroTipoFeed !== "tudo" ? "text-[#111]" : "text-gray-400"} />
          <span>Exibindo: {getLabel()}</span>
          <ChevronDown size={14} className={`transition-transform duration-200 text-gray-400 ${isFilterOpen ? "rotate-180" : ""}`} />
        </button>

        {isFilterOpen && (
          <div className="absolute top-full mt-2 left-0 w-52 bg-white/95 backdrop-blur-md border border-gray-200 rounded-xl shadow-[0_8px_30px_rgb(0,0,0,0.08)] z-50 p-1.5 animate-fade-in">
            {[
              { id: "tudo", label: "Tudo" },
              { id: "aula", label: "Aulas" },
              { id: "justificativa", label: "Justificativas" }
            ].map((tipo) => {
              const isAtivo = filtroTipoFeed === tipo.id;
              return (
                <button 
                  key={tipo.id} 
                  onClick={() => { setFiltroTipoFeed(tipo.id); setIsFilterOpen(false); }}
                  className={`w-full flex items-center justify-between px-3 py-2 text-[13px] font-medium rounded-lg transition-colors ${
                    isAtivo ? "bg-gray-100 text-gray-900 font-semibold" : "text-gray-600 hover:bg-gray-50 hover:text-gray-900"
                  }`}
                >
                  {tipo.label}
                  {isAtivo && <Check size={14} className="text-[#111]" />}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}