import { ChevronLeft, ChevronRight, ArrowLeft } from "lucide-react";

export default function CalendarHeader({
  onBack, mesIdx, setMesIdx, meses,
  user, abas, opcoesProfessor,
  opcoesDaUnidade = opcoesProfessor, unidadesProfessor = [], unidadeSelecionada = "", setUnidadeSelecionada, onUnidadeChange,
  turmaSelecionada, setTurmaSelecionada, onTurmaChange,
  materiasProfessor = [], materiaSelecionada = "", onMateriaChange,
  serie, setSerie,
  mostrarSeletor, unicaOpcao, modoConferencia = false, tourDemo = false,
}) {
  return (
    <div className="sticky top-6 z-40 max-w-[1200px] mx-auto px-4 sm:px-6 pt-2">
      <div className="bg-white/90 backdrop-blur-md rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-4 shadow-[0_8px_30px_rgb(0,0,0,0.04)] border border-gray-200">
        
        {/* Botão Voltar */}
        <button onClick={onBack} className="flex items-center gap-2 bg-gray-100 text-[#111111] rounded-xl px-4 py-2 font-semibold text-sm hover:bg-gray-200 transition-colors">
          <ArrowLeft className="w-4 h-4" strokeWidth={2.5} /> Voltar
        </button>

        {/* Navegação de Mês */}
        <div className="flex items-center gap-1 bg-gray-50 p-1 rounded-xl border border-gray-200">
          <button className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-white hover:shadow-sm transition-all" onClick={() => setMesIdx((i) => Math.max(0, i - 1))}>
            <ChevronLeft className="w-4 h-4 text-gray-600" strokeWidth={2.5} />
          </button>
          <div className="px-3 py-1">
            <select value={mesIdx} onChange={(e) => setMesIdx(parseInt(e.target.value, 10))} className="bg-transparent font-bold text-[#111] text-sm uppercase tracking-wider focus:outline-none cursor-pointer">
              {meses.map((m, i) => <option key={i} value={i} className="text-black">{m.rotulo}</option>)}
            </select>
          </div>
          <button className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-white hover:shadow-sm transition-all" onClick={() => setMesIdx((i) => Math.min(meses.length - 1, i + 1))}>
            <ChevronRight className="w-4 h-4 text-gray-600" strokeWidth={2.5} />
          </button>
        </div>

        {/* Seletores de Turma / Unidade */}
        <div className="flex items-center gap-2">
          {user && !modoConferencia && materiasProfessor.length > 1 && (
            <div className="bg-gray-50 border border-gray-200 rounded-xl px-3 py-2">
              <select
                value={materiaSelecionada}
                onChange={(event) => onMateriaChange?.(event.target.value)}
                aria-label="Matéria do calendário"
                className="max-w-40 bg-transparent font-semibold text-[#111] text-[13px] focus:outline-none cursor-pointer"
              >
                {materiasProfessor.map((materia) => (
                  <option key={materia.id} value={materia.id}>
                    {materia.nome} · {materia.ano}
                  </option>
                ))}
              </select>
            </div>
          )}
          {user && !modoConferencia && unidadesProfessor.length > 1 && (
            <div className="bg-gray-50 border border-gray-200 rounded-xl px-3 py-2">
              <select data-tour-target={tourDemo ? "calendar-unit" : undefined} value={unidadeSelecionada} onChange={(e) => (onUnidadeChange || setUnidadeSelecionada)(e.target.value)} className="max-w-36 bg-transparent font-semibold text-[#111] text-[13px] focus:outline-none cursor-pointer">
                {unidadesProfessor.map((unidade) => <option key={unidade} value={unidade}>{unidade}</option>)}
              </select>
            </div>
          )}
          {mostrarSeletor && (
            <div className="bg-[#111] rounded-xl px-3 py-2 shadow-sm">
              <select
                data-tour-target={tourDemo && unidadeSelecionada ? "calendar-class" : undefined}
                value={user && !modoConferencia ? turmaSelecionada : serie}
                onChange={(e) => {
                  if (user && !modoConferencia) {
                    const turma = e.target.value;
                    if (onTurmaChange) onTurmaChange(turma);
                    else {
                      const opcao = opcoesDaUnidade.find((o) => o.turma === turma);
                      setTurmaSelecionada(turma);
                      if (opcao) setSerie(opcao.aba);
                    }
                  } else { setSerie(e.target.value); }
                }}
                className="bg-transparent font-bold text-white text-[13px] uppercase focus:outline-none cursor-pointer"
              >
                {user && !modoConferencia ? opcoesDaUnidade.map((o) => <option key={`${o.unidade}-${o.turma}`} value={o.turma} className="text-black">{o.serie} - {o.turma}</option>) : abas.map((a) => <option key={a.id || a} value={a.id || a} className="text-black">{a.rotulo || a}</option>)}
              </select>
            </div>
          )}
          {!mostrarSeletor && user && unicaOpcao && (
            <div className="bg-[#111] rounded-xl px-4 py-2 text-[12px] font-bold uppercase tracking-wider text-white">
              {`${unicaOpcao.serie} - ${unicaOpcao.turma}`}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}