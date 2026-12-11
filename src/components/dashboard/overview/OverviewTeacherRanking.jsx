import { useMemo, useState } from "react";
import {
  Trophy, Medal, Users, CheckCircle2, TrendingUp, Filter, ChevronDown, Eye
} from "lucide-react";

function normalizarTexto(valor) {
  return String(valor || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

export default function OverviewTeacherRanking({ professores = [], unidades = [], visivel = false, onAlternarVisibilidade, carregando = false }) {
  const [unidadeSelecionada, setUnidadeSelecionada] = useState("todas");
  const [ordenacao, setOrdenacao] = useState("concluidas");
  const [mostrarFiltroUnidade, setMostrarFiltroUnidade] = useState(false);

  const ranking = useMemo(() => {
    let lista = [...professores];
    if (unidadeSelecionada !== "todas") {
      lista = lista.filter((p) => normalizarTexto(p.unidade) === normalizarTexto(unidadeSelecionada));
    } else {
      const agrupados = new Map();
      lista.forEach((p) => {
        const chave = p.uid || normalizarTexto(p.email) || normalizarTexto(p.nome);
        if (!agrupados.has(chave)) agrupados.set(chave, { ...p, unidades: [p.unidade], concluidas: 0, pendentes: 0, justificadas: 0 });
        const atual = agrupados.get(chave);
        if (!atual.unidades.some((u) => normalizarTexto(u) === normalizarTexto(p.unidade))) atual.unidades.push(p.unidade);
        atual.concluidas += p.concluidas || 0;
        atual.pendentes += p.pendentes || 0;
        atual.justificadas += p.justificadas || 0;
      });
      lista = Array.from(agrupados.values()).map((p) => {
        const total = p.concluidas + p.pendentes + p.justificadas;
        return { ...p, total, percentual: total ? Math.round((p.concluidas / total) * 100) : 0 };
      });
    }

    if (ordenacao === "concluidas") lista.sort((a, b) => b.concluidas - a.concluidas || b.percentual - a.percentual || a.nome.localeCompare(b.nome, "pt-BR"));
    else if (ordenacao === "percentual") lista.sort((a, b) => b.percentual - a.percentual || b.concluidas - a.concluidas);
    else if (ordenacao === "az") lista.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    else if (ordenacao === "za") lista.sort((a, b) => b.nome.localeCompare(a.nome, "pt-BR"));

    return lista.slice(0, 10);
  }, [professores, unidadeSelecionada, ordenacao]);

  const totalProfessores = useMemo(() => {
    if (unidadeSelecionada === "todas") {
      return new Set(professores.map((p) => p.uid || normalizarTexto(p.email) || normalizarTexto(p.nome))).size;
    }
    return professores.filter((p) => normalizarTexto(p.unidade) === normalizarTexto(unidadeSelecionada)).length;
  }, [professores, unidadeSelecionada]);

  const opcoesUnidades = useMemo(() => [...new Set(unidades)].sort((a, b) => a.localeCompare(b, "pt-BR")), [unidades]);

  function obterPosicao(index) { return `${index + 1}º`; }
  function obterCorPosicao(index) {
    if (index === 0) return "text-yellow-600 font-bold bg-yellow-50";
    if (index === 1) return "text-gray-600 font-bold bg-gray-100";
    if (index === 2) return "text-orange-600 font-bold bg-orange-50";
    return "text-gray-400 font-medium bg-transparent";
  }

  return (
    <section className="mt-10">
      <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        
        {/* Cabeçalho do Card */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-5 border-b border-gray-100">
          <div className="flex items-center gap-2">
            <Trophy size={18} className="text-gray-500" />
            <h2 className="text-base font-bold text-gray-900">Top 10 professores</h2>
          </div>
          <div className="flex items-center gap-3">
            <span className="rounded-lg bg-gray-100 px-3 py-1 text-xs font-semibold text-gray-600">
              {!visivel ? "•• professores" : carregando ? "— professores" : `${totalProfessores} professores`}
            </span>
            <button 
              type="button" 
              onClick={onAlternarVisibilidade} 
              className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-600 shadow-sm hover:bg-gray-50 transition-colors" 
              aria-pressed={visivel}
            >
              <Eye size={14} /> {visivel ? "Ocultar" : "Exibir"}
            </button>
          </div>
        </div>

        {/* Filtros e Ordenação */}
        <div className="border-b border-gray-100 px-5 py-3 flex flex-wrap items-center gap-3 bg-gray-50/50">
          <div className="flex items-center gap-2 text-gray-500">
            <Filter size={14} />
          </div>
          
          <div className="relative">
            <button
              type="button"
              onClick={() => setMostrarFiltroUnidade(!mostrarFiltroUnidade)}
              className="flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 transition hover:bg-gray-50"
            >
              <span className="max-w-[150px] truncate">{unidadeSelecionada === "todas" ? "Todas as unidades" : unidadeSelecionada}</span>
              <ChevronDown size={14} className={`shrink-0 text-gray-400 transition-transform ${mostrarFiltroUnidade ? "rotate-180" : ""}`} />
            </button>

            {mostrarFiltroUnidade && (
              <div className="absolute left-0 top-full z-30 mt-2 max-h-56 w-56 overflow-y-auto rounded-xl border border-gray-200 bg-white p-1.5 shadow-lg animate-fade-in">
                <button
                  type="button"
                  onClick={() => { setUnidadeSelecionada("todas"); setMostrarFiltroUnidade(false); }}
                  className={`w-full rounded-lg px-3 py-2 text-left text-xs font-medium transition ${unidadeSelecionada === "todas" ? "bg-gray-100 text-black font-semibold" : "text-gray-600 hover:bg-gray-50"}`}
                >
                  Todas as unidades
                </button>
                {opcoesUnidades.map((unidade) => (
                  <button
                    type="button"
                    key={unidade}
                    onClick={() => { setUnidadeSelecionada(unidade); setMostrarFiltroUnidade(false); }}
                    className={`w-full rounded-lg px-3 py-2 text-left text-xs font-medium transition ${normalizarTexto(unidadeSelecionada) === normalizarTexto(unidade) ? "bg-gray-100 text-black font-semibold" : "text-gray-600 hover:bg-gray-50"}`}
                  >
                    {unidade}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1 ml-auto">
            {[{ id: "concluidas", label: "Mais aulas" }, { id: "percentual", label: "Maior taxa" }, { id: "az", label: "A–Z" }, { id: "za", label: "Z–A" }].map((item) => (
              <button
                type="button"
                key={item.id}
                onClick={() => setOrdenacao(item.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${ordenacao === item.id ? "bg-white border border-gray-200 text-gray-900 shadow-sm" : "bg-transparent text-gray-500 hover:bg-gray-100"}`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="px-5">
          {!visivel || carregando ? (
            <div className="divide-y divide-gray-100" aria-label="Carregue o ranking para exibir os dados">
              {Array.from({ length: 5 }, (_, index) => (
                <div key={`ranking-placeholder-${index}`} className="flex animate-pulse items-center gap-3 py-5">
                  <div className="h-7 w-7 rounded-full bg-gray-200" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3 w-40 rounded bg-gray-200" />
                    <div className="h-2 w-28 rounded bg-gray-200" />
                  </div>
                  <div className="h-3 w-16 rounded bg-gray-200" />
                </div>
              ))}
            </div>
          ) : ranking.length > 0 ? (
            <div className="divide-y divide-gray-100">
              {ranking.map((professor, index) => {
                const percentual = Math.min(professor.percentual || 0, 100);
                return (
                  <div key={professor.uid || professor.email || professor.nome} className="py-4">
                    <div className="flex items-center gap-3">
                      <div className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] ${obterCorPosicao(index)}`}>
                        {index < 3 ? <Medal size={14} /> : obterPosicao(index)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <h3 className="truncate text-sm font-semibold text-gray-900">{professor.nome}</h3>
                        </div>
                        <p className="mt-0.5 truncate text-[11px] font-medium text-gray-500">
                          {professor.unidades?.length ? professor.unidades.join(", ") : professor.unidade}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-sm font-bold text-gray-900">{professor.concluidas} <span className="text-xs font-normal text-gray-500">aulas</span></p>
                        <p className="mt-0.5 text-[11px] font-medium text-gray-500">{percentual}%</p>
                      </div>
                    </div>

                    <div className="ml-10 mt-2.5 flex items-center gap-3">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-gray-100">
                        <div className="h-full rounded-full bg-[#111] transition-all duration-700" style={{ width: `${percentual}%` }} />
                      </div>
                      <span className="min-w-[55px] text-right text-[10px] font-medium text-gray-500">{professor.total} reg.</span>
                    </div>

                    <div className="ml-10 mt-2 flex flex-wrap items-center gap-3 text-[10px] font-medium text-gray-500">
                      <span className="flex items-center gap-1"><CheckCircle2 size={12} className="text-emerald-500" /> {professor.concluidas} ok</span>
                      <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-amber-400" /> {professor.pendentes} pend</span>
                      <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-blue-400" /> {professor.justificadas} just</span>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-gray-50">
                <Users size={18} className="text-gray-400" />
              </div>
              <p className="text-sm font-semibold text-gray-700">Nenhum professor encontrado</p>
              <p className="mt-1 max-w-[230px] text-xs text-gray-500">Não existem registros para esse filtro.</p>
            </div>
          )}
        </div>

        {visivel && ranking.length > 0 && (
          <div className="flex items-center justify-between border-t border-gray-100 bg-gray-50 px-5 py-3">
            <div className="flex items-center gap-1.5">
              <TrendingUp size={14} className="text-gray-500" />
              <span className="text-[11px] font-semibold text-gray-600 uppercase tracking-wider">Ranking por aulas</span>
            </div>
            <span className="text-[11px] font-semibold text-gray-500">TOP {ranking.length}</span>
          </div>
        )}
      </div>
    </section>
  );
}