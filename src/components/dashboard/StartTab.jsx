// src/pages/StartTab.jsx
import { useState, useMemo, useEffect } from "react";
import { useAuth } from "../../hooks/useAuth";
import { useChecksDoProfessor } from "../../hooks/useChecksDoProfessor";
import { useCalendario } from "../../hooks/useCalendario";
import { extrairSerieTurma } from "../../utils/turmas";
import { obterTurmasAtivas } from "../../utils/turmasAtivas";
import { obterDataAtual, obterLimiteDePendencias } from "../../config/dataAtual";
import { calcularResumoPorTurma } from "../../utils/classDaySummary";

import StartHeader from "./start/StartHeader";
import StartStats from "./start/StartStats";
import { ChatModal } from "../../features/chat/components/ChatModal";
import { useChatModal } from "../../features/chat/hooks/useChatModal";
import { Eye } from "lucide-react";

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

function pertenceAoPeriodo(data, filtroTempo, hoje) {
  if (filtroTempo === "hoje") return data.getTime() === hoje.getTime();
  if (filtroTempo === "mes") {
    return data.getFullYear() === hoje.getFullYear() && data.getMonth() === hoje.getMonth();
  }
  if (filtroTempo === "ano") return data.getFullYear() === hoje.getFullYear();
  return true;
}

export default function StartTab({
  onBack,
  onChat,
  onDirects,
  onOpenProfile,
  onOpenTab,
  atalhosInicio = [],
  atalhosPessoa = [],
  atalhosEntidade = [],
  onOpenPerson,
  onFamily,
  onDownloadPDF,
  familyMode,
}) {
  const { user } = useAuth();
  const [filtroTempo, setFiltroTempo] = useState("mes");
  const periodoChecks = useMemo(() => {
    const hoje = obterDataAtual();
    if (filtroTempo === "hoje") return formatarDataLocal(hoje);
    if (filtroTempo === "mes") return {
      inicio: formatarDataLocal(new Date(hoje.getFullYear(), hoje.getMonth(), 1)),
      fim: formatarDataLocal(new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0)),
    };
    if (filtroTempo === "ano") return String(hoje.getFullYear());
    return null;
  }, [filtroTempo]);
  const [secoesVisiveis, setSecoesVisiveis] = useState({ resumo: false, turmas: false, unidades: false });
  const algumaSecaoVisivel = Object.values(secoesVisiveis).some(Boolean);
  const { checksDocumentos, carregandoChecks } = useChecksDoProfessor(user?.uid, periodoChecks, algumaSecaoVisivel);
  const { isDiaLetivo, calendarios, carregandoCalendarios } = useCalendario(algumaSecaoVisivel);
  const chat = useChatModal();

  const [statsReais, setStatsReais] = useState({
    concluidas: 0,
    pendentes: 0,
    justificadas: 0,
  });
  const [carregandoStats, setCarregandoStats] = useState(true);
  const [statsPorTurma, setStatsPorTurma] = useState([]);
  const [statsPorUnidade, setStatsPorUnidade] = useState([]);
  const alternarSecao = (secao) => setSecoesVisiveis((atuais) => ({ ...atuais, [secao]: !atuais[secao] }));

  // Turmas ativas, respeitando as unidades e turmas inativas.
  const turmasAtivasPorUnidade = useMemo(() => obterTurmasAtivas(user), [user]);
  const userTurmas = useMemo(() => Object.values(turmasAtivasPorUnidade).flat(), [turmasAtivasPorUnidade]);

  useEffect(() => {
    if (!algumaSecaoVisivel) return undefined;
    if (carregandoChecks || carregandoCalendarios) {
      if (secoesVisiveis.resumo) setCarregandoStats(true);
      return undefined;
    }

    if (!user || !userTurmas.length || !calendarios.length) {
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
        pertenceAoPeriodo: (data) => pertenceAoPeriodo(data, filtroTempo, hoje),
        isDiaLetivo: (data, turma, _serie, unidade) =>
          isDiaLetivo(data, turma, extrairSerieTurma(turma) || turma, unidade),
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
    user,
    userTurmas.length,
    turmasAtivasPorUnidade,
    checksDocumentos,
    filtroTempo,
    isDiaLetivo,
    calendarios,
    carregandoChecks,
    carregandoCalendarios,
    secoesVisiveis.resumo,
  ]);

  return (
    <div className="w-full min-w-0 pb-10 animate-fade-in">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <StartHeader
          user={user}
          filtroTempo={filtroTempo}
          setFiltroTempo={setFiltroTempo}
          onBack={onBack}
          onChat={onChat || chat.abrir}
          onDirects={onDirects}
          onProfile={onOpenProfile}
          onFamily={onFamily}
          onDownloadPDF={onDownloadPDF}
          familyMode={familyMode}
        />

        <div className="mb-8 mt-8 flex flex-col gap-1 px-1">
          <h1 className="flex flex-wrap items-center gap-2 text-2xl font-black tracking-tight text-gray-900 sm:text-3xl">
            Olá,
            <span className="inline-block rounded-lg bg-pensi-yellow px-3 py-0.5 text-black shadow-sm">
              {(user?.nome || "Professor").trim().split(/\s+/)[0]}
            </span>
            !
          </h1>
          <p className="mt-1 text-sm font-medium text-gray-500">Bom ter você aqui novamente. Aqui está o resumo do seu dia.</p>
        </div>

        {(atalhosInicio.length > 0 || atalhosPessoa.length > 0 || atalhosEntidade.length > 0) && (
          <div className="mb-5 flex flex-wrap gap-2" aria-label="Atalhos">
            {atalhosInicio.map((atalho) => {
              const config = {
                feed: { label: "Feed", action: () => onOpenTab?.("feed") },
                directs: { label: "Meus directs", action: onDirects },
                profile: { label: "Meu perfil", action: onOpenProfile },
              }[atalho];
              return config ? <button key={atalho} type="button" onClick={config.action} className="rounded-full border border-gray-200 bg-white px-4 py-2 text-xs font-bold text-gray-700 shadow-sm transition hover:border-amber-300 hover:bg-amber-50">{config.label}</button> : null;
            })}
            {atalhosPessoa.map((pessoa) => <button key={pessoa.id} type="button" onClick={() => onOpenPerson?.(pessoa)} className="rounded-full border border-gray-200 bg-white px-4 py-2 text-xs font-bold text-gray-700 shadow-sm transition hover:border-amber-300 hover:bg-amber-50">Perfil: {pessoa.nome}</button>)}
            {atalhosEntidade.map((atalho) => <button key={atalho.id} type="button" onClick={() => onNavigate?.(atalho)} className="rounded-full border border-gray-200 bg-white px-4 py-2 text-xs font-bold text-gray-700 shadow-sm transition hover:border-amber-300 hover:bg-amber-50">{atalho.label}</button>)}
          </div>
        )}

        <StartStats
          carregando={carregandoStats || carregandoChecks || carregandoCalendarios}
          stats={statsReais}
          porTurma={statsPorTurma}
          porUnidade={statsPorUnidade}
          secoesVisiveis={secoesVisiveis}
          onAlternarSecao={alternarSecao}
        />

      </div>
      <ChatModal aberto={chat.aberto} onClose={chat.fechar} />
    </div>
  );
}
