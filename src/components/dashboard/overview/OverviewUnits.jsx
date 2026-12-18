import { Building2, MapPin, ChevronRight, Eye } from "lucide-react";

export default function OverviewUnits({
  isDiretor = false,
  porUnidade,
  onOpenUnit,
  visivel = false,
  onAlternarVisibilidade,
  carregando = false,
}) {
  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between px-1">
        <h2 className="flex items-center gap-2 text-lg font-bold text-gray-900">
          <Building2 size={18} className="text-gray-500" />
          {isDiretor ? "Unidade" : "Unidades"}
        </h2>
        <button 
          type="button" 
          onClick={onAlternarVisibilidade} 
          className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-600 shadow-sm transition hover:bg-gray-50" 
          aria-pressed={visivel}
        >
          <Eye size={14} /> {visivel ? "Ocultar" : "Exibir"}
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {(!visivel || carregando) ? (
          Array.from({ length: 3 }, (_, index) => (
            <div key={`placeholder-${index}`} className="h-44 animate-pulse rounded-2xl border border-gray-200 bg-white p-5">
              <div className="mb-5 flex items-center gap-3">
                <div className="h-9 w-9 rounded-xl bg-gray-200" />
                <div className="space-y-2">
                  <div className="h-3 w-28 rounded bg-gray-200" />
                  <div className="h-2 w-20 rounded bg-gray-200" />
                </div>
              </div>
              <div className="mb-4 h-3 w-24 rounded bg-gray-200" />
              <div className="h-1.5 rounded-full bg-gray-200" />
              <div className="mt-5 h-3 w-36 rounded bg-gray-200" />
            </div>
          ))
        ) : porUnidade.map((unidade) => {
          const total = (unidade.c || 0) + (unidade.p || 0) + (unidade.j || 0);
          const percentual = total ? Math.round((unidade.c / total) * 100) : 0;

          return (
            <button
              type="button"
              key={unidade.nome}
              onClick={() => onOpenUnit(unidade)}
              className="group flex flex-col rounded-2xl border border-gray-200 bg-white p-5 text-left shadow-sm transition-all hover:border-gray-300 hover:shadow-md"
            >
              <div className="mb-4 flex w-full items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gray-50 text-gray-600">
                    <Building2 size={18} strokeWidth={2} />
                  </div>
                  <div className="min-w-0">
                    <h3 className="truncate text-[15px] font-bold text-gray-900">{unidade.nome}</h3>
                    <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] font-medium text-gray-500">
                      <MapPin size={12} /> {unidade.regional || "Não atribuído"}
                    </p>
                  </div>
                </div>
              </div>

              <div className="mb-2 flex w-full items-center justify-between">
                <span className="text-xs font-semibold text-gray-600">{percentual}% concluído</span>
                <ChevronRight size={16} className="text-gray-400 transition-colors group-hover:text-black" />
              </div>

              <div className="h-1.5 w-full overflow-hidden rounded-full bg-gray-100">
                <div className="h-full rounded-full bg-[#111] transition-all duration-500" style={{ width: `${percentual}%` }} />
              </div>

              <div className="mt-4 flex items-center gap-4 border-t border-gray-100 pt-3 text-[11px] font-medium text-gray-500">
                <span><strong className="text-gray-800">{unidade.c || 0}</strong> Ok</span>
                <span><strong className="text-gray-800">{unidade.p || 0}</strong> Pend</span>
                <span><strong className="text-gray-800">{unidade.j || 0}</strong> Just</span>
              </div>
            </button>
          );
        })}

        {visivel && !carregando && porUnidade.length === 0 && (
          <div className="col-span-full rounded-2xl border border-dashed border-gray-200 bg-white p-10 text-center">
            <Building2 className="mx-auto mb-2 h-8 w-8 text-gray-300" />
            <p className="text-sm font-semibold text-gray-500">Nenhuma unidade encontrada</p>
          </div>
        )}
      </div>
    </section>
  );
}