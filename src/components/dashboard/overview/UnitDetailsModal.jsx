import { useEffect, useMemo, useState } from "react";
import {
  Building2, CheckCircle2, Clock3, FileCheck2, Search,
  RotateCcw, SlidersHorizontal, ChevronDown, CalendarDays, UserRound, Activity,
  ArrowLeft, MessageSquareText, Eye, EyeOff,
} from "lucide-react";
import { where } from "firebase/firestore";
import { useAuth } from "../../../hooks/useAuth";
import { useFirestorePagination } from "../../../hooks/useFirestorePagination";
import { filtrarRegistrosPorAno, obterAnoLetivoAtual } from "../../../utils/anoLetivo";
import { normalizarTurma, normalizarUnidadeParaBusca } from "../../../utils/turmas";

function normalizarTexto(valor) {
  return String(valor || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

function nomeCompletoTurma(turma) {
  const nome = String(turma.turma || "").trim();
  if (!nome) return "";

  const serie = String(turma.serie || "").trim();
  const turno = String(turma.turno || "").trim();
  const nomeComSerie = serie && !normalizarTurma(nome).startsWith(normalizarTurma(serie))
    ? `${serie} ${nome}`
    : nome;
  return turno && !normalizarTurma(nomeComSerie).endsWith(normalizarTurma(turno))
    ? `${nomeComSerie} - ${turno}`
    : nomeComSerie;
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
  { id: "justificado", label: "Justificadas", icon: FileCheck2, color: "text-amber-700", active: "bg-amber-50 border-amber-200", dot: "bg-amber-500", ring: "#f59e0b" },
];

const inputClass = "min-w-0 w-full rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm font-medium text-gray-800 outline-none transition focus:border-black cursor-pointer";
const HISTORICO_VAZIO = [];

function CircularProgress({ percent, visible = false, size = 96, stroke = 10 }) {
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (Math.min(visible ? percent : 0, 100) / 100) * circumference;
  const color = "#000000";

  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} stroke="#f3f4f6" strokeWidth={stroke} fill="none" />
        <circle cx={size / 2} cy={size / 2} r={radius} stroke={color} strokeWidth={stroke} fill="none" strokeLinecap="round" strokeDasharray={circumference} strokeDashoffset={offset} className="transition-all duration-700" />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-base font-medium tabular-nums text-gray-700">{visible ? `${percent}%` : "•••"}</span>
      </div>
    </div>
  );
}

export default function UnitDetailsModal({ unidade, onClose, visivel = false, onAlternarVisibilidade, carregando = false, erro = "" }) {
  const { user } = useAuth();
  const [aba, setAba] = useState("unidade");
  const [turmaAberta, setTurmaAberta] = useState(null);
  const [limitePorUnidade, setLimitePorUnidade] = useState({ unidade: "", valor: 10 });
  const [filtroTurma, setFiltroTurma] = useState("Todas");
  const [filtroStatus, setFiltroStatus] = useState("Todos");
  const [filtroProfessor, setFiltroProfessor] = useState("");
  const [filtroAtividade, setFiltroAtividade] = useState("Todas");
  const [busca, setBusca] = useState("");
  const [dataInicio, setDataInicio] = useState("");
  const [dataFim, setDataFim] = useState("");
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);

  const unidadeKey = unidade?.nome || "";
  const anoLetivo = obterAnoLetivoAtual();
  const restricoesTurmas = useMemo(
    () => unidadeKey ? [where("unidade", "==", unidadeKey)] : [],
    [unidadeKey]
  );
  const {
    items: itensTurmas,
    loading: carregandoTurmas,
    error: erroTurmas,
    hasMore: temMaisTurmas,
    loadMore: carregarMaisTurmas,
    reload: recarregarTurmas,
  } = useFirestorePagination({
    uid: user?.uid,
    enabled: aba === "turmas" && Boolean(unidadeKey && user?.uid),
    collectionName: "turmas_escolares",
    cachePrefix: "turmas_escolares:",
    cacheKey: `catalogo:${normalizarUnidadeParaBusca(unidadeKey)}`,
    constraints: restricoesTurmas,
  });

  const historico = unidade?.historico || HISTORICO_VAZIO;

  const turmasDoCatalogo = useMemo(
    () => filtrarRegistrosPorAno(itensTurmas, anoLetivo)
      .filter((turma) => normalizarUnidadeParaBusca(turma.unidade) === normalizarUnidadeParaBusca(unidadeKey))
      .map(nomeCompletoTurma)
      .filter(Boolean),
    [itensTurmas, anoLetivo, unidadeKey]
  );
  const turmas = useMemo(() => {
    const turmasComDados = new Map();
    historico.forEach((registro) => {
      const nome = String(registro.turma || "").trim();
      const chave = normalizarTurma(nome);
      if (chave && !turmasComDados.has(chave)) turmasComDados.set(chave, nome);
    });
    const nomesCatalogados = new Map(turmasDoCatalogo.map((turma) => [normalizarTurma(turma), turma]));
    return [...turmasComDados].map(([chave, nome]) => nomesCatalogados.get(chave) || nome)
      .sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [historico, turmasDoCatalogo]);

  const limiteTurmas = limitePorUnidade.unidade === unidadeKey ? limitePorUnidade.valor : 10;
  const turmasVisiveis = turmas.slice(0, limiteTurmas);
  const professores = useMemo(() => [...new Set(historico.map((item) => item.responsavel).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR")), [historico]);
  const atividades = useMemo(() => [...new Set(historico.map((item) => item.tipo).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR")), [historico]);

  useEffect(() => {
    if (aba === "turmas" && !carregandoTurmas && temMaisTurmas && turmas.length < limiteTurmas && itensTurmas.length > 0) {
      carregarMaisTurmas();
    }
  }, [aba, carregandoTurmas, temMaisTurmas, turmas.length, limiteTurmas, itensTurmas.length, carregarMaisTurmas]);

  const historicoBase = useMemo(() => {
    const termoProfessor = normalizarTexto(filtroProfessor);
    const termoBusca = normalizarTexto(busca);
    return historico.filter((item) => {
      if (filtroTurma !== "Todas" && normalizarTurma(item.turma) !== normalizarTurma(filtroTurma)) return false;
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

  if (!unidade) return null;

  return (
    <section className="flex h-full min-h-0 w-full flex-col">
      <header className="mb-6 flex shrink-0 items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-bold tracking-tight text-gray-950">{unidade.nome}</h1>
          <p className="mt-1 text-sm text-gray-500">Regional: {unidade.regional || "Não atribuído"}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onAlternarVisibilidade}
            aria-label={visivel ? "Ocultar estatísticas da unidade" : "Exibir estatísticas da unidade"}
            aria-pressed={visivel}
            className="rounded-lg p-2 text-gray-500 transition hover:bg-gray-100 hover:text-gray-900"
          >
            {visivel ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
          <button type="button" onClick={onClose} className="inline-flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm font-semibold text-gray-700 transition hover:bg-gray-50" aria-label="Voltar para a Visão Geral">
            <ArrowLeft size={16} /> Voltar
          </button>
        </div>
      </header>

      {carregando ? (
        <div className="flex min-h-0 flex-1 items-center justify-center text-sm text-gray-500" role="status">Carregando os dados desta unidade...</div>
      ) : <div className="min-h-0 flex-1 overflow-y-auto hide-scrollbar">
        {erro && <p role="alert" className="mb-4 rounded-xl border border-rose-100 bg-rose-50 px-4 py-3 text-sm text-rose-700">{erro}</p>}
        <div className="pb-5">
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
            ) : null}
            <button type="button" onClick={() => setFiltrosAbertos(!filtrosAbertos)} className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${filtrosAbertos || temFiltros ? "bg-gray-100 text-gray-900" : "bg-transparent text-gray-500 hover:bg-gray-100"}`}>
              <SlidersHorizontal size={14} /> Filtros
              {temFiltros && <span className="h-1.5 w-1.5 rounded-full bg-black" />}
              <ChevronDown size={13} className={`transition-transform ${filtrosAbertos ? "rotate-180" : ""}`} />
            </button>
          </div>

          {!turmaAberta && <div className="mb-6 rounded-2xl border border-gray-100 bg-white p-5">
            <div className="flex flex-col sm:flex-row items-center justify-between gap-6">
              <div className="flex flex-col items-center sm:items-start">
                <div className="mb-1 flex items-center gap-2">
                  <span className="text-xs font-medium text-gray-500">Total de registros</span>
                </div>
                <span className="text-3xl font-semibold tabular-nums text-gray-900">{visivel ? total : "•••"}</span>
              </div>
              <CircularProgress percent={percentual} visible={visivel} />
            </div>
            <div className="mt-6 grid grid-cols-3 gap-3 border-t border-gray-100 pt-6">
              {STATUS.map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.id} className="flex flex-col justify-between rounded-xl border border-gray-100 p-3">
                    <div className={`mb-2 flex items-center gap-1.5 text-[11px] font-medium ${item.color}`}>
                      <Icon size={14} /> {item.label}
                    </div>
                    <span className="text-lg font-medium tabular-nums text-gray-800">{visivel ? estatisticas[item.id] : "•••"}</span>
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
              </div>
          {carregandoTurmas && turmas.length === 0 && (
            <p className="rounded-2xl border border-gray-100 bg-white p-6 text-center text-sm text-gray-500" role="status">
              Carregando turmas…
            </p>
          )}
          {erroTurmas && turmas.length === 0 && (
            <div className="rounded-2xl border border-rose-100 bg-rose-50 p-5 text-center">
              <p className="mb-3 text-sm text-rose-700">Não foi possível carregar as turmas desta unidade.</p>
              <button type="button" onClick={recarregarTurmas} className="text-xs font-semibold text-rose-700 underline">
                Tentar novamente
              </button>
            </div>
          )}
              {turmasVisiveis.map((turma) => {
            const registros = historicoBase.filter((i) => normalizarTurma(i.turma) === normalizarTurma(turma));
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
                      <div className="min-w-0">
                        <button type="button" onClick={() => abrirTurma(turma)} className="text-left text-sm font-medium text-gray-900 transition hover:text-gray-600">{turma}</button>
                        <p className="mt-0.5 text-[11px] text-gray-400">{visivel ? soma : "•••"} registros</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium tabular-nums text-gray-600">{visivel ? `${pct}%` : "•••"}</span>
                      </div>
                    </div>
                    <div className="mb-3 h-1 w-full overflow-hidden rounded-full bg-gray-100">
                      <div className="h-full rounded-full bg-black transition-all" style={{ width: `${visivel ? pct : 0}%` }} />
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                      {STATUS.map((item) => (
                        <button key={item.id} onClick={() => selecionarStatusTurma(turma, item.id)} aria-label={visivel ? `${item.label}: ${qtd[item.id]} registros em ${turma}` : `${item.label} em ${turma}`} className="flex items-center gap-1 rounded-md py-1 text-left transition hover:text-gray-950">
                          <span className="text-[11px] font-medium text-gray-500">{item.label}</span>
                          <span className="text-[11px] tabular-nums text-gray-700">{visivel ? qtd[item.id] : "•••"}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
              {!carregandoTurmas && !erroTurmas && !turmas.length && <p className="rounded-2xl border border-dashed border-gray-200 bg-white p-6 text-center text-sm text-gray-400">Nenhuma turma com dados nesta unidade.</p>}
              {(turmasVisiveis.length < turmas.length || temMaisTurmas) && (
                <button
                  type="button"
                  onClick={() => {
                    setLimitePorUnidade((atual) => ({
                      unidade: unidadeKey,
                      valor: (atual.unidade === unidadeKey ? atual.valor : 10) + 10,
                    }));
                    if (limiteTurmas >= turmas.length && temMaisTurmas) carregarMaisTurmas();
                  }}
                  disabled={carregandoTurmas}
                  className="w-full rounded-xl border border-gray-200 bg-white px-4 py-3 text-xs font-semibold text-gray-600 transition hover:bg-gray-50"
                >
                  {carregandoTurmas ? "Carregando…" : "Carregar mais turmas"}
                </button>
              )}
              {erroTurmas && turmas.length > 0 && (
                <button type="button" onClick={recarregarTurmas} className="w-full py-2 text-xs font-semibold text-rose-700">
                  Falha ao carregar mais turmas. Tentar novamente
                </button>
              )}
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
                <p className="mt-1 text-xs text-gray-400">Regional: {unidade.regional || "Não atribuído"}</p>
              </div>
              <div className="rounded-2xl border border-gray-100 bg-white p-4">
                <div className="mb-1 flex items-center justify-between text-xs font-medium text-gray-500">
                  Registros no período
                </div>
                <p className="text-xl font-medium tabular-nums text-gray-800">{visivel ? total : "•••"}</p>
                <p className="text-xs text-gray-500">Considerando os filtros selecionados</p>
              </div>
              <div className="rounded-2xl border border-gray-100 bg-white p-4">
                <div className="mb-1 flex items-center justify-between text-xs font-medium text-gray-500">
                  Professores encontrados
                </div>
                <p className="text-xl font-medium tabular-nums text-gray-800">{visivel ? new Set(historicoBase.map((item) => item.responsavel).filter(Boolean)).size : "•••"}</p>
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
                  <div className="flex items-center gap-1">
                    <p className="text-[11px] text-gray-400">{visivel ? historicoFiltrado.length : "•••"} resultados</p>
                  </div>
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
                        <span className={`flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-medium ${item.status === "realizado" ? "bg-emerald-50 text-emerald-700" : item.status === "pendente" ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-700"}`}>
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
      </div>}
    </section>
  );
}
