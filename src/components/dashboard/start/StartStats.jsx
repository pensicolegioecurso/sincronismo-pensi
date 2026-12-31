// src/components/dashboard/start/StartStats.jsx
import { useState } from "react";
import {
  CheckCircle2, AlertCircle, Clock, Loader2,
  Building2, ChevronDown, ChevronUp, BookOpen, Eye
} from "lucide-react";

const COR_BASE = "#eab308";
const COR_META = "#22c55e";

function corDoPercentual(percent) {
  return percent >= 80 ? COR_META : COR_BASE;
}

const TABS = [
  { id: "padrao", label: "Padrão" },
  { id: "maior", label: "Maior valor" },
  { id: "menor", label: "Menor valor" },
  { id: "az", label: "A-Z" },
  { id: "za", label: "Z-A" },
];

function ListaCard({ titulo, itens, itemIcone, carregando }) {
  const [abaAtiva, setAbaAtiva] = useState("padrao");
  const [expandidos, setExpandidos] = useState({});

  const toggleExpandir = (id) => setExpandidos((p) => ({ ...p, [id]: !p[id] }));

  const dadosOrdenados = [...itens];
  if (abaAtiva === "maior") dadosOrdenados.sort((a, b) => (b.c + b.p + b.j) - (a.c + a.p + a.j));
  if (abaAtiva === "menor") dadosOrdenados.sort((a, b) => (a.c + a.p + a.j) - (b.c + b.p + b.j));
  if (abaAtiva === "az") dadosOrdenados.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  if (abaAtiva === "za") dadosOrdenados.sort((a, b) => b.nome.localeCompare(a.nome, "pt-BR"));

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between px-1">
        <h2 className="flex items-center gap-2 text-lg font-bold text-gray-900">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gray-100 text-gray-600">{itemIcone}</span>
          {titulo}
        </h2>
      </div>
      <div className="rounded-2xl border border-gray-200 bg-white p-2 sm:p-4">

      {carregando ? (
        <div className="space-y-3 px-3 py-4">
          {[0, 1, 2, 3].map((item) => <div key={item} className="flex items-center justify-between border-b border-gray-50 p-3 last:border-0"><div className="flex items-center gap-3"><div className="h-8 w-8 rounded-full border border-gray-200" /><div className="space-y-2"><div className="h-3 w-32 rounded bg-gray-100" /><div className="h-2 w-20 rounded bg-gray-50" /></div></div><div className="h-3 w-16 rounded bg-gray-100" /></div>)}
        </div>
      ) : (
      <>
      {/* Abas */}
      <div className="flex items-center gap-1.5 px-3 sm:px-4 py-3 overflow-x-auto no-scrollbar">
        {TABS.map((tab) => (
          <button key={tab.id} onClick={() => setAbaAtiva(tab.id)} className={`px-3 py-1.5 rounded-full text-[11px] font-bold whitespace-nowrap transition-all ${abaAtiva === tab.id ? "bg-black text-white" : "bg-transparent text-gray-500 hover:bg-gray-100"}`}>
            {tab.label}
          </button>
        ))}
      </div>

      {/* Lista */}
      <div className="flex flex-col">
        {dadosOrdenados.length === 0 && <p className="text-center text-xs text-gray-400 py-6">Nenhum dado disponível.</p>}
        {dadosOrdenados.map((item, idx) => {
          const totalItem = item.c + item.p + item.j;
          const pct = totalItem > 0 ? Math.round((item.c / totalItem) * 100) : 0;
          const isExpanded = expandidos[item.nome];

          return (
            <div key={`${item.nome}-${idx}`} className="flex flex-col border-b border-gray-50 last:border-0">
              <div onClick={() => toggleExpandir(item.nome)} className="flex items-center justify-between p-3 sm:p-4 cursor-pointer hover:bg-gray-50 transition rounded-2xl group">
                <div className="flex items-center gap-3 sm:gap-4 min-w-0 flex-1">
                  <div className="w-8 h-8 rounded-full border border-gray-200 flex items-center justify-center shrink-0 group-hover:border-gray-300 transition">
                    {itemIcone}
                  </div>
                  <div className="flex flex-col min-w-0 flex-1">
                    <span className="text-sm font-bold text-gray-900 truncate">{item.nome}</span>
                    {item.unidade && titulo === "Minhas Turmas" && (
                      <span className="text-[10px] text-gray-400 font-bold uppercase truncate">{item.unidade}</span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0 ml-2">
                  <span className="text-sm font-black text-gray-900 tabular-nums">
                    {item.c} <span className="text-[11px] font-bold text-gray-400">de {totalItem}</span>
                  </span>
                  <div className="w-4 h-4 flex items-center justify-center text-gray-400">
                    {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                  </div>
                </div>
              </div>

              <div className="px-3 sm:px-4 pb-3 sm:pb-4">
                <div className="h-1.5 w-full bg-gray-100 rounded-full overflow-hidden">
                  <div className="h-full rounded-full transition-all duration-1000" style={{ width: `${pct}%`, backgroundColor: corDoPercentual(pct) }} />
                </div>
              </div>

              {isExpanded && (
                <div className="px-3 sm:px-4 pb-4 animate-fade-in bg-gray-50/50 rounded-b-2xl mx-2 mb-2">
                  <div className="flex flex-col gap-2 pt-3">
                    <div className="flex items-center justify-between bg-white rounded-xl px-3 py-2 border border-gray-100">
                      <span className="flex items-center gap-2 text-xs font-bold text-gray-600"><CheckCircle2 size={14} className="text-emerald-500" /> Concluídas</span>
                      <span className="text-sm font-black text-gray-900">{item.c}</span>
                    </div>
                    <div className="flex items-center justify-between bg-white rounded-xl px-3 py-2 border border-gray-100">
                      <span className="flex items-center gap-2 text-xs font-bold text-gray-600"><Clock size={14} className="text-rose-500" /> Pendentes</span>
                      <span className="text-sm font-black text-gray-900">{item.p}</span>
                    </div>
                    <div className="flex items-center justify-between bg-white rounded-xl px-3 py-2 border border-gray-100">
                      <span className="flex items-center gap-2 text-xs font-bold text-gray-600"><AlertCircle size={14} className="text-amber-500" /> Justificadas</span>
                      <span className="text-sm font-black text-gray-900">{item.j}</span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
      </>
      )}
      </div>
    </section>
  );
}

export default function StartStats({
  carregando,
  stats,
  porTurma = [],
  porUnidade = [],
  secoesVisiveis = {},
  onAlternarSecao,
  tourDemo = false,
}) {
  const totalGeral = stats.concluidas + stats.pendentes + stats.justificadas;
  const percentualConcluidas = totalGeral > 0 ? Math.round((stats.concluidas / totalGeral) * 100) : 0;
  const percentualConcluidasExato = totalGeral > 0 ? (stats.concluidas / totalGeral) * 100 : 0;
  const percentualPendentesExato = totalGeral > 0 ? (stats.pendentes / totalGeral) * 100 : 0;
  const gradienteResumo = totalGeral > 0
    ? `conic-gradient(#111827 0% ${percentualConcluidasExato}%, #ef4444 ${percentualConcluidasExato}% ${percentualConcluidasExato + percentualPendentesExato}%, #f59e0b ${percentualConcluidasExato + percentualPendentesExato}% 100%)`
    : "#e5e7eb";
  const valorVisivel = (valor) => !secoesVisiveis.resumo ? "••" : carregando ? "—" : valor;
  return (
    <section className="mb-8 space-y-6">
      {/* CARD RESUMO GERAL */}
      <div>
        <div className="mb-4 flex items-center justify-between px-1">
          <h2 className="text-lg font-bold text-gray-900">Resumo do período</h2>
          <div className="flex items-center gap-2">
            <button type="button" data-tour-target={tourDemo ? "overview-eye" : undefined} onClick={() => onAlternarSecao?.("resumo")} className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 bg-white px-3 py-1.5 text-[11px] font-bold text-gray-600 shadow-sm hover:bg-gray-50" aria-pressed={Boolean(secoesVisiveis.resumo)} title={secoesVisiveis.resumo ? "Ocultar dados" : "Exibir dados"}>
              <Eye size={14} /> {secoesVisiveis.resumo ? "Ocultar" : "Exibir"}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="flex flex-col items-center justify-center rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
            <p className="text-5xl font-extrabold tracking-tighter text-gray-900">{valorVisivel(percentualConcluidas)}{secoesVisiveis.resumo && !carregando ? "%" : ""}</p>
            <p className="mt-2 text-sm font-medium text-gray-500">Média de Conclusão</p>
          </div>
          <div className="flex flex-col items-center justify-center rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
            <div
              role="img"
              aria-label={`Total ${totalGeral} registros: ${stats.concluidas} concluídas, ${stats.pendentes} pendentes e ${stats.justificadas} justificadas`}
              className="relative flex h-40 w-40 items-center justify-center rounded-full p-5"
              style={{ background: secoesVisiveis.resumo && !carregando ? gradienteResumo : "#e5e7eb" }}
            >
              <div className="flex h-full w-full flex-col items-center justify-center rounded-full bg-white text-center">
                {carregando && secoesVisiveis.resumo ? (
                  <Loader2 className="h-7 w-7 animate-spin text-gray-400" />
                ) : (
                  <>
                    <span className="block text-2xl font-bold text-gray-900">{valorVisivel(totalGeral)}</span>
                    <span className="block text-[10px] text-gray-500">Total de registros</span>
                    <span className="mt-1 block text-xs font-semibold text-gray-700">{valorVisivel(percentualConcluidas)}{secoesVisiveis.resumo && !carregando ? "%" : ""} concluídos</span>
                  </>
                )}
              </div>
            </div>
            <div className="mt-5 grid w-full max-w-md grid-cols-3 gap-2 text-center">
              {[
                { label: "Concluídas", value: stats.concluidas, color: "bg-gray-900" },
                { label: "Pendentes", value: stats.pendentes, color: "bg-red-500" },
                { label: "Justificadas", value: stats.justificadas, color: "bg-amber-500" },
              ].map((item) => (
                <div key={item.label} className="min-w-0">
                  <span className={`mx-auto mb-1 block h-2.5 w-2.5 rounded-full ${item.color}`} />
                  <p className="text-[10px] font-medium text-gray-500">{item.label}</p>
                  <p className="text-sm font-bold tabular-nums text-gray-900">{valorVisivel(item.value)}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="mb-3 flex flex-wrap justify-end gap-x-4 gap-y-2">
        <label htmlFor="exibir-minhas-turmas" className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-gray-500 hover:text-gray-800">
          <input
            id="exibir-minhas-turmas"
            type="checkbox"
            checked={Boolean(secoesVisiveis.turmas)}
            onChange={() => onAlternarSecao?.("turmas")}
            data-tour-target={tourDemo ? "overview-my-classes" : undefined}
            className="h-3.5 w-3.5 accent-black"
          />
          Minhas turmas
        </label>
        <label htmlFor="exibir-minhas-unidades" className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-gray-500 hover:text-gray-800">
          <input
            id="exibir-minhas-unidades"
            type="checkbox"
            checked={Boolean(secoesVisiveis.unidades)}
            onChange={() => onAlternarSecao?.("unidades")}
            data-tour-target={tourDemo ? "overview-my-units" : undefined}
            className="h-3.5 w-3.5 accent-black"
          />
          Minhas unidades
        </label>
      </div>

      {secoesVisiveis.turmas && (
        <ListaCard
          titulo="Minhas Turmas"
          itens={porTurma}
          itemIcone={<BookOpen size={14} className="text-gray-500" />}
          carregando={carregando}
        />
      )}
      {secoesVisiveis.unidades && (
        <ListaCard
          titulo="Minhas Unidades"
          itens={porUnidade}
          itemIcone={<Building2 size={14} className="text-gray-500" />}
          carregando={carregando}
        />
      )}
    </section>
  );
}
