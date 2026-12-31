// src/pages/StartTab.jsx
import { useState, useMemo, useEffect, useRef } from "react";
import { CalendarDays, ChevronDown, Filter } from "lucide-react";
import { useAuth } from "../../hooks/useAuth";
import { useChecksDoProfessor } from "../../hooks/useChecksDoProfessor";
import { useCalendario } from "../../hooks/useCalendario";
import { extrairSerieTurma } from "../../utils/turmas";
import { obterTurmasAtivas } from "../../utils/turmasAtivas";
import { obterDataAtual, obterLimiteDePendencias } from "../../config/dataAtual";
import { calcularResumoPorTurma } from "../../utils/classDaySummary";
import { obterInicioVinculoTurma } from "../../utils/vinculosTurmaMateria";

import StartStats from "./start/StartStats";

function converterData(valor) {
  if (!valor) return null;

  if (typeof valor === "string") {
    const partes = valor.slice(0, 10).split("-");
    if (partes.length !== 3) return null;
    const [ano, mes, dia] = partes.map(Number);
    if (!ano || !mes || !dia) return null;
    return new Date(ano, mes - 1, dia);
  }

  if (valor instanceof Date) {
    return new Date(valor.getFullYear(), valor.getMonth(), valor.getDate());
  }

  if (typeof valor.toDate === "function") {
    return converterData(valor.toDate());
  }

  return null;
}

function formatarDataLocal(data) {
  const ano = data.getFullYear();
  const mes = String(data.getMonth() + 1).padStart(2, "0");
  const dia = String(data.getDate()).padStart(2, "0");
  return `${ano}-${mes}-${dia}`;
}

function pertenceAoPeriodo(data, filtroPeriodo, dataReferencia, dataInicioCustom, dataFimCustom) {
  if (filtroPeriodo === "dia") return formatarDataLocal(data) === formatarDataLocal(dataReferencia);
  if (filtroPeriodo === "mes") {
    return data.getFullYear() === dataReferencia.getFullYear()
      && data.getMonth() === dataReferencia.getMonth();
  }
  if (filtroPeriodo === "ano") return data.getFullYear() === dataReferencia.getFullYear();
  if (filtroPeriodo === "custom") {
    const dataString = formatarDataLocal(data);
    return Boolean(dataInicioCustom && dataFimCustom && dataInicioCustom <= dataFimCustom
      && dataString >= dataInicioCustom && dataString <= dataFimCustom);
  }
  return false;
}

const DADOS_TOUR = {
  user: {
    uid: "tour-demo",
    nome: "Professora Exemplo",
    cargo: "professor",
    cargos: ["professor"],
    unidade: ["Unidade Aurora", "Unidade Horizonte"],
    turmas: {
      "Unidade Aurora": ["7º ano A"],
      "Unidade Horizonte": ["8º ano B"],
    },
  },
  stats: { concluidas: 8, pendentes: 3, justificadas: 1 },
  porTurma: [
    { nome: "7º ano A", unidade: "Unidade Aurora", c: 8, p: 3, j: 1 },
    { nome: "8º ano B", unidade: "Unidade Horizonte", c: 6, p: 2, j: 1 },
  ],
  porUnidade: [
    { nome: "Unidade Aurora", c: 8, p: 3, j: 1 },
    { nome: "Unidade Horizonte", c: 6, p: 2, j: 1 },
  ],
};

function StartTabLive({ tourDemo = false, onTourInteraction }) {
  const { user: authenticatedUser } = useAuth();
  const user = tourDemo ? DADOS_TOUR.user : authenticatedUser;
  const [filtroPeriodo, setFiltroPeriodo] = useState("mes");
  const [dataReferencia, setDataReferencia] = useState(obterDataAtual);
  const [dataInicioCustom, setDataInicioCustom] = useState("");
  const [dataFimCustom, setDataFimCustom] = useState("");
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const filterRef = useRef(null);

  const periodoChecks = useMemo(() => {
    if (filtroPeriodo === "dia") return formatarDataLocal(dataReferencia);
    if (filtroPeriodo === "mes") return {
      inicio: formatarDataLocal(new Date(dataReferencia.getFullYear(), dataReferencia.getMonth(), 1)),
      fim: formatarDataLocal(new Date(dataReferencia.getFullYear(), dataReferencia.getMonth() + 1, 0)),
    };
    if (filtroPeriodo === "ano") return String(dataReferencia.getFullYear());
    if (filtroPeriodo === "custom" && dataInicioCustom && dataFimCustom && dataInicioCustom <= dataFimCustom) {
      return { inicio: dataInicioCustom, fim: dataFimCustom };
    }
    return null;
  }, [filtroPeriodo, dataReferencia, dataInicioCustom, dataFimCustom]);

  useEffect(() => {
    function handleClickOutside(event) {
      if (filterRef.current && !filterRef.current.contains(event.target)) {
        setIsFilterOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const alterarPeriodo = (direcao) => {
    setDataReferencia((atual) => {
      if (filtroPeriodo === "dia") {
        const proximaData = new Date(atual);
        proximaData.setDate(proximaData.getDate() + direcao);
        return proximaData;
      }
      if (filtroPeriodo === "ano") {
        return new Date(atual.getFullYear() + direcao, atual.getMonth(), 1);
      }
      return new Date(atual.getFullYear(), atual.getMonth() + direcao, 1);
    });
  };

  const labelPeriodo = filtroPeriodo === "dia"
    ? dataReferencia.toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" })
    : filtroPeriodo === "ano"
      ? String(dataReferencia.getFullYear())
      : `${dataReferencia.toLocaleDateString("pt-BR", { month: "long" })} ${dataReferencia.getFullYear()}`;
  const [secoesVisiveis, setSecoesVisiveis] = useState(() => tourDemo
    ? { resumo: false, turmas: false, unidades: false }
    : { resumo: true, turmas: false, unidades: false });
  const algumaSecaoVisivel = Object.values(secoesVisiveis).some(Boolean);
  const { checksDocumentos, carregandoChecks } = useChecksDoProfessor(user?.uid, periodoChecks, algumaSecaoVisivel && !tourDemo);
  const { isDiaLetivo, calendarios, carregandoCalendarios } = useCalendario(algumaSecaoVisivel && !tourDemo);

  const [statsReais, setStatsReais] = useState(tourDemo ? DADOS_TOUR.stats : {
    concluidas: 0,
    pendentes: 0,
    justificadas: 0,
  });
  const [carregandoStats, setCarregandoStats] = useState(!tourDemo);
  const [statsPorTurma, setStatsPorTurma] = useState(tourDemo ? DADOS_TOUR.porTurma : []);
  const [statsPorUnidade, setStatsPorUnidade] = useState(tourDemo ? DADOS_TOUR.porUnidade : []);
  const alternarSecao = (secao) => {
    const visivel = !secoesVisiveis[secao];
    setSecoesVisiveis((atuais) => ({ ...atuais, [secao]: !atuais[secao] }));
    if (tourDemo && visivel) onTourInteraction?.(secao === "resumo" ? "overview" : secao);
  };

  // Turmas ativas, respeitando as unidades e turmas inativas.
  const turmasAtivasPorUnidade = useMemo(() => obterTurmasAtivas(user), [user]);
  const userTurmas = useMemo(() => Object.values(turmasAtivasPorUnidade).flat(), [turmasAtivasPorUnidade]);

  useEffect(() => {
    if (tourDemo) return undefined;
    if (!algumaSecaoVisivel) return undefined;
    if (carregandoChecks || carregandoCalendarios) {
      if (secoesVisiveis.resumo) setCarregandoStats(true);
      return undefined;
    }

    if (!user || !userTurmas.length) {
      setStatsReais({ concluidas: 0, pendentes: 0, justificadas: 0 });
      setStatsPorTurma([]);
      setStatsPorUnidade([]);
      setCarregandoStats(false);
      return undefined;
    }

    let cancelado = false;
    if (secoesVisiveis.resumo) setCarregandoStats(true);

    try {
      const hoje = obterDataAtual();
      hoje.setHours(0, 0, 0, 0);
      const hojeString = formatarDataLocal(hoje);
      const cadastro = converterData(user.criadoEm);
      const dataCadastro = cadastro ? formatarDataLocal(cadastro) : "1970-01-01";
      const limitePendencias = obterLimiteDePendencias(hoje);
      const datasCalendario = new Set();

      calendarios.forEach((calendario) => {
        const inicio = converterData(calendario.inicio);
        const fim = converterData(calendario.fim);
        if (!inicio || !fim || inicio > fim) return;
        const atual = new Date(inicio);
        while (atual <= fim) {
          if (atual.getDay() !== 0 && atual.getDay() !== 6) {
            datasCalendario.add(formatarDataLocal(atual));
          }
          atual.setDate(atual.getDate() + 1);
        }
      });

      const resumo = calcularResumoPorTurma({
        turmasPorUnidade: turmasAtivasPorUnidade,
        checks: checksDocumentos,
        dias: [...datasCalendario].sort(),
        dataCadastro,
        hoje: hojeString,
        limitePendencias,
        pertenceAoPeriodo: (data) => pertenceAoPeriodo(
          data,
          filtroPeriodo,
          dataReferencia,
          dataInicioCustom,
          dataFimCustom
        ),
        isDiaLetivo: (data, turma, _serie, unidade) =>
          isDiaLetivo(data, turma, extrairSerieTurma(turma) || turma, unidade),
        inicioVinculoTurma: (unidade, turma) => obterInicioVinculoTurma(user, unidade, turma),
        incluirSemDados: true,
      });

      if (!cancelado) {
        setStatsReais(resumo.total);
        setStatsPorTurma(resumo.porTurma);
        setStatsPorUnidade(resumo.porUnidade);
        setCarregandoStats(false);
      }
    } catch (err) {
      console.error("Erro ao calcular estatísticas:", err);
      if (!cancelado) {
        setStatsReais({ concluidas: 0, pendentes: 0, justificadas: 0 });
        setStatsPorTurma([]);
        setStatsPorUnidade([]);
        setCarregandoStats(false);
      }
    }

    return () => { cancelado = true; };
  }, [
    algumaSecaoVisivel,
    tourDemo,
    user,
    userTurmas.length,
    turmasAtivasPorUnidade,
    checksDocumentos,
    filtroPeriodo,
    dataReferencia,
    dataInicioCustom,
    dataFimCustom,
    isDiaLetivo,
    calendarios,
    carregandoChecks,
    carregandoCalendarios,
    secoesVisiveis.resumo,
  ]);

  return (
    <div className="h-[740px] w-full min-w-0 overflow-hidden p-5 animate-fade-in">
      <div className="h-full overflow-y-auto hide-scrollbar">
        <div className="mb-8 flex flex-col gap-1 px-1">
          <h1 className="text-2xl font-bold tracking-tight text-gray-950">
            Olá, {(user?.nome || "Professor").trim().split(/\s+/)[0]}!
          </h1>
          <p className="mt-1 text-sm text-gray-500">Bom ter você aqui novamente. Aqui está o resumo do seu dia.</p>
        </div>

        <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <div className="relative" ref={filterRef}>
              <button
                type="button"
                onClick={() => setIsFilterOpen((aberto) => !aberto)}
                aria-expanded={isFilterOpen}
                aria-label="Filtros do período"
                className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors ${
                  filtroPeriodo !== "mes" ? "bg-black text-white" : "bg-gray-100 text-gray-800 hover:bg-gray-200"
                }`}
              >
                <Filter size={14} />
                Filtros
                <ChevronDown size={14} className="ml-1 opacity-60" />
              </button>

              {isFilterOpen && (
                <div className="absolute left-0 top-full z-50 mt-2 w-72 rounded-xl border border-gray-200 bg-white p-4 shadow-lg animate-fade-in">
                  <div className="mb-4">
                    <span className="mb-2 block text-[11px] font-bold uppercase tracking-wider text-gray-400">Período</span>
                    <div className="flex gap-1 rounded-xl border border-gray-100 bg-gray-50 p-1">
                      {[
                        { id: "dia", label: "Dia" },
                        { id: "mes", label: "Mês" },
                        { id: "ano", label: "Ano" },
                        { id: "custom", label: "Customizado" },
                      ].map((periodo) => (
                        <button
                          key={periodo.id}
                          type="button"
                          onClick={() => {
                            setFiltroPeriodo(periodo.id);
                            if (periodo.id !== "custom") setDataReferencia(obterDataAtual());
                          }}
                          aria-pressed={filtroPeriodo === periodo.id}
                          className={`flex-1 rounded-lg py-2 text-xs font-bold transition-all ${
                            filtroPeriodo === periodo.id
                              ? "bg-white text-gray-900 shadow-sm ring-1 ring-black/5"
                              : "text-gray-500 hover:text-gray-900"
                          }`}
                        >
                          {periodo.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {filtroPeriodo !== "custom" ? (
                    <div className="mb-4 flex items-center justify-between rounded-xl border border-gray-100 bg-gray-50 p-1">
                      <button
                        type="button"
                        onClick={() => alterarPeriodo(-1)}
                        aria-label="Período anterior"
                        className="rounded-lg p-2 transition hover:bg-white hover:shadow-sm"
                      >
                        <ChevronDown size={14} className="rotate-90" />
                      </button>
                      <span className="text-xs font-bold capitalize text-gray-700">{labelPeriodo}</span>
                      <button
                        type="button"
                        onClick={() => alterarPeriodo(1)}
                        aria-label="Próximo período"
                        className="rounded-lg p-2 transition hover:bg-white hover:shadow-sm"
                      >
                        <ChevronDown size={14} className="-rotate-90" />
                      </button>
                    </div>
                  ) : (
                    <div className="mb-4 space-y-2 rounded-xl border border-gray-100 bg-gray-50 p-2">
                      <label className="flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-2 py-1.5">
                        <CalendarDays size={14} className="text-gray-400" />
                        <span className="sr-only">Data inicial</span>
                        <input
                          type="date"
                          value={dataInicioCustom}
                          onChange={(event) => setDataInicioCustom(event.target.value)}
                          className="w-full bg-transparent text-xs font-bold outline-none"
                        />
                      </label>
                      <label className="flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-2 py-1.5">
                        <CalendarDays size={14} className="text-gray-400" />
                        <span className="sr-only">Data final</span>
                        <input
                          type="date"
                          value={dataFimCustom}
                          onChange={(event) => setDataFimCustom(event.target.value)}
                          className="w-full bg-transparent text-xs font-bold outline-none"
                        />
                      </label>
                      {dataInicioCustom && dataFimCustom && dataInicioCustom > dataFimCustom && (
                        <p className="px-1 text-[11px] font-medium text-red-600">A data inicial deve ser anterior à final.</p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        <StartStats
          carregando={carregandoStats || carregandoChecks || carregandoCalendarios}
          stats={statsReais}
          porTurma={statsPorTurma}
          porUnidade={statsPorUnidade}
          secoesVisiveis={secoesVisiveis}
          onAlternarSecao={alternarSecao}
          tourDemo={tourDemo}
        />

      </div>
    </div>
  );
}

export default function StartTab({ tourDemo = false, onTourInteraction }) {
  return <StartTabLive tourDemo={tourDemo} onTourInteraction={onTourInteraction} />;
}
