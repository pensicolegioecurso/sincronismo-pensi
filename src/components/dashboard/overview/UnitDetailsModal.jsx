import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useBottomSheet } from "../../../hooks/useBottomSheet";
import {
  X, Building2, Users, CheckCircle2, Clock3, FileCheck2, Search,
  RotateCcw, SlidersHorizontal, ChevronDown, CalendarDays, UserRound, Activity,
  ArrowLeft, MessageSquareText,
} from "lucide-react";

function normalizarTexto(valor) {
  return String(valor || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

function obterObservacao(item) {
  const campos = [item.observacao, item.justificativa, item.motivo, item.descricao, item.comentario, item.comentarios, item.relato, item.observacaoAula, item.descricaoAula, item.texto];
  return campos.find((valor) => typeof valor === "string" && valor.trim()) || "";
}

function formatarData(data) {
  if (!data) return "";
  const [ano, mes, dia] = data.split("-");
  return `${dia}/${mes}/${ano}`;
}

const STATUS = [
  { id: "realizado", label: "Concluídas", icon: CheckCircle2, color: "text-emerald-700", active: "bg-emerald-50 border-emerald-200", dot: "bg-emerald-500", ring: "#22c55e" },
  { id: "pendente", label: "Pendentes", icon: Clock3, color: "text-rose-700", active: "bg-rose-50 border-rose-200", dot: "bg-rose-500", ring: "#ef4444" },
  { id: "justificado", label: "Justificadas", icon: FileCheck2, color: "text-sky-700", active: "bg-sky-50 border-sky-200", dot: "bg-sky-500", ring: "#0ea5e9" },
];

const inputClass = "min-w-0 w-full rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm font-medium text-gray-800 outline-none transition focus:border-black cursor-pointer";

function CircularProgress({ percent, size = 96, stroke = 10 }) {
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (Math.min(percent, 100) / 100) * circumference;
  const color = "#000000";

  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} stroke="#f3f4f6" strokeWidth={stroke} fill="none" />
        <circle cx={size / 2} cy={size / 2} r={radius} stroke={color} strokeWidth={stroke} fill="none" strokeLinecap="round" strokeDasharray={circumference} strokeDashoffset={offset} className="transition-all duration-700" />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-base font-medium tabular-nums text-gray-700">{percent}%</span>
      </div>
    </div>
  );
}

export default function UnitDetailsModal({ unidade, onClose }) {
  const { closing, close } = useBottomSheet(onClose);
  const [aba, setAba] = useState("unidade");
  const [turmaAberta, setTurmaAberta] = useState(null);
  const [filtroTurma, setFiltroTurma] = useState("Todas");
  const [filtroStatus, setFiltroStatus] = useState("Todos");
  const [filtroProfessor, setFiltroProfessor] = useState("");
  const [filtroAtividade, setFiltroAtividade] = useState("Todas");
  const [busca, setBusca] = useState("");
  const [dataInicio, setDataInicio] = useState("");
  const [dataFim, setDataFim] = useState("");
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);

  const historico = unidade?.historico || [];

  const turmas = useMemo(() => [...new Set(unidade?.turmas || [])].sort((a, b) => a.localeCompare(b, "pt-BR")), [unidade]);
  const professores = useMemo(() => [...new Set(historico.map((item) => item.responsavel).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR")), [historico]);
  const atividades = useMemo(() => [...new Set(historico.map((item) => item.tipo).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR")), [historico]);

  const historicoBase = useMemo(() => {
    const termoProfessor = normalizarTexto(filtroProfessor);
    const termoBusca = normalizarTexto(busca);
    return historico.filter((item) => {
      if (filtroTurma !== "Todas" && normalizarTexto(item.turma) !== normalizarTexto(filtroTurma)) return false;
      if (termoProfessor && !normalizarTexto(item.responsavel).includes(termoProfessor)) return false;
      if (filtroAtividade !== "Todas" && item.tipo !== filtroAtividade) return false;
      if (dataInicio && item.data < dataInicio) return false;
      if (dataFim && item.data > dataFim) return false;
      if (termoBusca && !normalizarTexto([item.turma, item.responsavel, item.tipo, item.dataFormatada, obterObservacao(item)].join(" ")).includes(termoBusca)) return false;
      return true;
    });
  }, [historico, filtroTurma, filtroProfessor, filtroAtividade, busca, dataInicio, dataFim]);

  const historicoFiltrado = useMemo(() => historicoBase.filter((item) => filtroStatus === "Todos" || item.status === filtroStatus), [historicoBase, filtroStatus]);

  const estatisticas = useMemo(() => ({
    realizado: historicoBase.filter((item) => item.status === "realizado").length,
    pendente: historicoBase.filter((item) => item.status === "pendente").length,
    justificado: historicoBase.filter((item) => item.status === "justificado").length,
  }), [historicoBase]);

  const total = estatisticas.realizado + estatisticas.pendente + estatisticas.justificado;
  const percentual = total ? Math.round((estatisticas.realizado / total) * 100) : 0;

  const temFiltros = filtroTurma !== "Todas" || filtroStatus !== "Todos" || filtroProfessor !== "" || filtroAtividade !== "Todas" || busca !== "" || dataInicio !== "" || dataFim !== "";

  function limparFiltros() {
    setFiltroTurma(turmaAberta || "Todas"); setFiltroStatus("Todos"); setFiltroProfessor(""); setFiltroAtividade("Todas");
    setBusca(""); setDataInicio(""); setDataFim("");
  }

  function selecionarStatusTurma(turma, status) {
    setFiltroTurma(turma);
    setFiltroStatus(status);
    setTurmaAberta(turma);
  }

  function abrirTurma(turma) {
    setFiltroTurma(turma);
    setFiltroStatus("Todos");
    setTurmaAberta(turma);
  }

  function voltarParaTurmas() {
    setTurmaAberta(null);
    setFiltroTurma("Todas");
    setFiltroStatus("Todos");
  }

  function selecionarDataInicio(valor) { setDataInicio(valor); if (dataFim && valor && valor > dataFim) setDataFim(valor); }
  function selecionarDataFim(valor) { setDataFim(valor); if (dataInicio && valor && valor < dataInicio) setDataInicio(valor); }

  const abas = [
    { id: "unidade", label: "Geral" },
    { id: "turmas", label: "Turmas" },
  ];

  if (!unidade) return null;

  return createPortal(
    <div className={`bottom-sheet-backdrop fixed inset-0 z-[99999] flex items-end justify-center bg-gray-950/35 backdrop-blur-sm ${closing ? "is-closing" : ""}`} onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}>
      <div className={`bottom-sheet-panel flex max-h-[94dvh] w-full max-w-4xl flex-col overflow-hidden rounded-t-[28px] border border-gray-100 bg-white shadow-[0_-12px_40px_rgba(0,0,0,0.12)] ${closing ? "is-closing" : ""}`}>
        <header className="flex items-center justify-between border-b border-gray-200 bg-white px-5 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gray-50 text-gray-700">
              <Building2 size={20} strokeWidth={2} />
            </div>
            <div>
              <h2 className="text-base font-semibold text-gray-950 sm:text-lg">{unidade.nome}</h2>
              <p className="text-xs text-gray-500">{unidade.regional || "Sem regional"}</p>
            </div>
          </div>
          <button onClick={close} className="rounded-lg p-2 text-gray-400 transition hover:bg-gray-100 hover:text-black" aria-label="Fechar">
            <X size={20} />
          </button>
        </header>

        <div className="overflow-y-auto p-4 sm:p-6">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            {turmaAberta ? (
              <div className="flex min-w-0 items-center gap-3">
                <button type="button" onClick={voltarParaTurmas} className="flex shrink-0 items-center gap-1.5 rounded-lg px-2 py-2 text-xs font-medium text-gray-500 transition hover:bg-gray-100 hover:text-gray-900">
                  <ArrowLeft size={14} /> Turmas
                </button>
                <div className="min-w-0 border-l border-gray-200 pl-3">
                  <h3 className="text-sm font-medium text-gray-900">Registros</h3>
                  <p className="truncate text-xs text-gray-500">{turmaAberta}</p>
                </div>
              </div>
            ) : (
              <div className="flex rounded-xl bg-gray-100 p-1">
                {abas.map((item) => (
                  <button key={item.id} onClick={() => setAba(item.id)} className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${aba === item.id ? "bg-white text-gray-950" : "text-gray-500 hover:text-gray-800"}`}>
                    {item.label}
                  </button>
                ))}
              </div>
            )}
            <button onClick={() => setFiltrosAbertos(!filtrosAbertos)} className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${filtrosAbertos || temFiltros ? "bg-gray-100 text-gray-900" : "bg-transparent text-gray-500 hover:bg-gray-100"}`}>
              <SlidersHorizontal size={14} /> Filtros
              {temFiltros && <span className="h-1.5 w-1.5 rounded-full bg-black" />}
              <ChevronDown size={13} className={`transition-transform ${filtrosAbertos ? "rotate-180" : ""}`} />
            </button>
          </div>

          {!turmaAberta && <div className="mb-6 rounded-2xl border border-gray-100 bg-white p-5">
            <div className="flex flex-col sm:flex-row items-center justify-between gap-6">
              <div className="flex flex-col items-center sm:items-start">
                <span className="mb-1 text-xs font-medium text-gray-500">Total de registros</span>
                <span className="text-3xl font-semibold tabular-nums text-gray-900">{total}</span>
              </div>
              <CircularProgress percent={percentual} />
            </div>
            <div className="mt-6 grid grid-cols-3 gap-3 border-t border-gray-100 pt-6">
              {STATUS.map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.id} className="flex flex-col justify-between rounded-xl border border-gray-100 p-3">
                    <div className={`mb-2 flex items-center gap-1.5 text-[11px] font-medium ${item.color}`}>
                      <Icon size={14} /> {item.label}
                    </div>
                    <span className="text-lg font-medium tabular-nums text-gray-800">{estatisticas[item.id]}</span>
                  </div>
                );
              })}
            </div>
          </div>}

          {filtrosAbertos && (
            <div className="mb-6 rounded-2xl border border-gray-100 bg-white p-4 animate-fade-in">
              <div className="mb-4 flex items-center justify-between">
                <span className="text-sm font-semibold text-gray-800">Refinar consulta</span>
                <button onClick={limparFiltros} className="flex items-center gap-1 text-xs font-medium text-gray-500 hover:text-gray-900">
                  <RotateCcw size={12} /> Limpar filtros
                </button>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {!turmaAberta && <select value={filtroTurma} onChange={(e) => setFiltroTurma(e.target.value)} className={inputClass}>
                  <option value="Todas">Todas as turmas</option>
                  {turmas.map((turma) => <option key={turma} value={turma}>{turma}</option>)}
                </select>}
                <div className="relative">
                  <UserRound size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input type="text" list="lista-professores-unidade" value={filtroProfessor} onChange={(e) => setFiltroProfessor(e.target.value)} placeholder="Pesquisar professor..." className={`${inputClass} pl-9`} />
                  <datalist id="lista-professores-unidade">
                    {professores.map((professor) => <option key={professor} value={professor} />)}
                  </datalist>
                </div>
                <select value={filtroAtividade} onChange={(e) => setFiltroAtividade(e.target.value)} className={inputClass}>
                  <option value="Todas">Todas as atividades</option>
                  {atividades.map((atividade) => <option key={atividade} value={atividade}>{atividade}</option>)}
                </select>
                <select value={filtroStatus} onChange={(e) => setFiltroStatus(e.target.value)} className={inputClass}>
                  <option value="Todos">Todos os status</option>
                  <option value="realizado">Concluídas</option>
                  <option value="pendente">Pendentes</option>
                  <option value="justificado">Justificadas</option>
                </select>
                <div className="flex min-w-0 items-center gap-2 rounded-xl border border-gray-200 bg-white px-3">
                  <Search size={13} className="shrink-0 text-gray-400" />
                  <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar turma, aula ou texto..." className="w-full min-w-0 bg-transparent py-3 text-sm font-medium text-gray-800 outline-none" />
                </div>
                <div className="flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-3">
                  <CalendarDays size={14} className="shrink-0 text-gray-400" />
                  <span className="text-xs font-medium text-gray-500">Período</span>
                </div>
                <label className="min-w-0">
                  <span className="mb-1 block text-[10px] font-medium text-gray-500">Data inicial</span>
                  <input type="date" value={dataInicio} max={dataFim || undefined} onChange={(e) => selecionarDataInicio(e.target.value)} className={inputClass} />
                </label>
                <label className="min-w-0">
                  <span className="mb-1 block text-[10px] font-medium text-gray-500">Data final</span>
                  <input type="date" value={dataFim} min={dataInicio || undefined} onChange={(e) => selecionarDataFim(e.target.value)} className={inputClass} />
                </label>
                <div className="flex items-end">
                  <button onClick={() => { setDataInicio(""); setDataFim(""); }} disabled={!dataInicio && !dataFim} className="w-full rounded-xl border border-gray-200 bg-white px-3 py-3 text-xs font-medium text-gray-500 transition hover:bg-gray-50 hover:text-gray-900 disabled:cursor-not-allowed disabled:opacity-40">
                    Remover período
                  </button>
                </div>
              </div>
              {(dataInicio || dataFim) && (
                <p className="mt-3 text-[10px] font-semibold text-gray-500">
                  Período selecionado: {dataInicio ? formatarData(dataInicio) : "Início"} até {dataFim ? formatarData(dataFim) : "Hoje"}
                </p>
              )}
            </div>
          )}

          {!turmaAberta && aba === "turmas" && (
            <div className="space-y-2">
              <div className="mb-4 flex items-center justify-between px-1">
                <h3 className="text-sm font-semibold text-gray-900">Desempenho por turma</h3>
                <span className="text-xs text-gray-400">{turmas.length} turmas</span>
              </div>
              {turmas.map((turma) => {
                const registros = historicoBase.filter((i) => normalizarTexto(i.turma) === normalizarTexto(turma));
                const qtd = {
                  realizado: registros.filter((i) => i.status === "realizado").length,
                  pendente: registros.filter((i) => i.status === "pendente").length,
                  justificado: registros.filter((i) => i.status === "justificado").length,
                };
                const soma = qtd.realizado + qtd.pendente + qtd.justificado;
                const pct = soma ? Math.round((qtd.realizado / soma) * 100) : 0;
                return (
                  <div key={turma} className="rounded-xl border border-gray-100 bg-white px-4 py-3">
                    <div className="mb-2 flex items-center justify-between">
                      <div>
                        <button type="button" onClick={() => abrirTurma(turma)} className="text-left text-sm font-medium text-gray-900 transition hover:text-gray-600">{turma}</button>
                        <p className="mt-0.5 text-[11px] text-gray-400">{soma} registros</p>
                      </div>
                      <span className="text-sm font-medium tabular-nums text-gray-600">{pct}%</span>
                    </div>
                    <div className="mb-3 h-1 w-full overflow-hidden rounded-full bg-gray-100">
                      <div className="h-full rounded-full bg-black transition-all" style={{ width: `${pct}%` }} />
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                      {STATUS.map((item) => (
                        <button key={item.id} onClick={() => selecionarStatusTurma(turma, item.id)} aria-label={`${item.label}: ${qtd[item.id]} registros em ${turma}`} className="flex items-center gap-1 rounded-md py-1 text-left transition hover:text-gray-950">
                          <span className="text-[11px] font-medium text-gray-500">{item.label}</span>
                          <span className="text-[11px] tabular-nums text-gray-700">{qtd[item.id]}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
              {!turmas.length && <p className="rounded-2xl border border-dashed border-gray-200 bg-white p-6 text-center text-sm text-gray-400">Nenhuma turma cadastrada.</p>}
            </div>
          )}

          {!turmaAberta && aba === "unidade" && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-gray-100 bg-white p-4">
                <div className="mb-2 flex items-center gap-2 text-xs font-medium text-gray-500">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-gray-100 text-gray-700">
                    <Building2 size={14} />
                  </span>
                  Unidade
                </div>
                <p className="text-sm font-medium text-gray-900">{unidade.nome}</p>
                <p className="mt-1 text-xs text-gray-400">Regional: {unidade.regional || "Sem regional"}</p>
              </div>
              <div className="rounded-2xl border border-gray-100 bg-white p-4">
                <div className="mb-2 flex items-center gap-2 text-xs font-medium text-gray-500">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-gray-100 text-gray-600">
                    <Users size={14} />
                  </span>
                  Estrutura
                </div>
                <p className="text-xl font-medium tabular-nums text-gray-800">{turmas.length}</p>
                <p className="text-xs text-gray-500">Turmas cadastradas</p>
              </div>
              <div className="rounded-2xl border border-gray-100 bg-white p-4">
                <p className="mb-1 text-xs font-medium text-gray-500">Registros no período</p>
                <p className="text-xl font-medium tabular-nums text-gray-800">{total}</p>
                <p className="text-xs text-gray-500">Considerando os filtros selecionados</p>
              </div>
              <div className="rounded-2xl border border-gray-100 bg-white p-4">
                <p className="mb-1 text-xs font-medium text-gray-500">Professores encontrados</p>
                <p className="text-xl font-medium tabular-nums text-gray-800">{new Set(historicoBase.map((item) => item.responsavel).filter(Boolean)).size}</p>
                <p className="text-xs text-gray-500">Com registros no período</p>
              </div>
              <button onClick={() => setAba("turmas")} className="flex items-center justify-between rounded-2xl border border-gray-100 bg-white p-4 text-left transition hover:bg-gray-50 sm:col-span-2">
                <div>
                  <p className="text-xs font-medium text-gray-500">Desempenho</p>
                  <p className="mt-1 text-sm font-medium text-gray-900">Ver desempenho por turma</p>
                </div>
                <ArrowLeft size={17} className="rotate-180 text-gray-400" />
              </button>
            </div>
          )}

          {turmaAberta && (
            <div>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-1">
                <div>
                  <h3 className="text-sm font-semibold text-gray-900">Registros encontrados</h3>
                  <p className="text-[11px] text-gray-400">{historicoFiltrado.length} resultados</p>
                </div>
                {filtroStatus !== "Todos" && (
                  <button onClick={() => setFiltroStatus("Todos")} className="rounded-full border border-gray-200 bg-white px-3 py-1.5 text-[11px] font-medium text-gray-500 transition hover:bg-gray-50 hover:text-gray-900">Limpar status</button>
                )}
              </div>
              <div className="space-y-2">
                {historicoFiltrado.map((item) => {
                  const status = STATUS.find((s) => s.id === item.status);
                  const Icon = status?.icon || Activity;
                  const observacao = obterObservacao(item);
                  return (
                    <div key={item.id} className="rounded-2xl border border-gray-100 bg-white p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-gray-900">
                            {item.turma || "Sem turma"} <span className="ml-1 font-medium text-gray-400">· {item.tipo || "Atividade"}</span>
                          </p>
                          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-medium text-gray-500">
                            <span className="flex items-center gap-1"><CalendarDays size={12} />{item.dataFormatada || formatarData(item.data)}</span>
                            <span className="flex items-center gap-1"><UserRound size={12} />{item.responsavel || "Não identificado"}</span>
                          </div>
                        </div>
                        <span className={`flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-medium ${item.status === "realizado" ? "bg-emerald-50 text-emerald-700" : item.status === "pendente" ? "bg-rose-50 text-rose-700" : "bg-sky-50 text-sky-700"}`}>
                          <Icon size={11} />{status?.label || item.status}
                        </span>
                      </div>
                      {observacao && (
                        <div className="mt-3 rounded-xl border border-gray-100 bg-gray-50 p-3">
                          <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-medium text-gray-500">
                            <MessageSquareText size={12} />{item.status === "justificado" ? "Justificativa" : "Observação da aula"}
                          </div>
                          <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-gray-700">{observacao}</p>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              {!historicoFiltrado.length && <p className="rounded-2xl border border-dashed border-gray-200 bg-white p-8 text-center text-sm text-gray-400">Nenhum registro encontrado com esses filtros.</p>}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
