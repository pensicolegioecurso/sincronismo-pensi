import { useMemo, useState } from "react";
import CalendarHeader from "./CalendarHeader";
import CalendarGrid from "./CalendarGrid";
import CalendarDetailPanel from "./CalendarDetailPanel";

const ANO_TOUR = 2027;
const UNIDADES_TOUR = ["Unidade Aurora", "Unidade Horizonte"];
const OPCOES_TOUR = [
  { unidade: "Unidade Aurora", turma: "7º ano A", serie: "7º ano" },
  { unidade: "Unidade Aurora", turma: "8º ano B", serie: "8º ano" },
  { unidade: "Unidade Horizonte", turma: "6º ano A", serie: "6º ano" },
  { unidade: "Unidade Horizonte", turma: "9º ano B", serie: "9º ano" },
];
const NOMES_MESES = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];
const DIAS = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

function criarMeses() {
  return NOMES_MESES.map((rotulo, m) => ({ m, y: ANO_TOUR, rotulo }));
}

function criarSemanas(mes) {
  const primeiroDia = new Date(ANO_TOUR, mes, 1);
  const inicio = new Date(primeiroDia);
  inicio.setDate(inicio.getDate() - ((inicio.getDay() + 6) % 7));
  const fim = new Date(ANO_TOUR, mes + 1, 0);
  const semanas = [];

  for (let cursor = new Date(inicio), indice = 1; cursor <= fim; cursor.setDate(cursor.getDate() + 7), indice += 1) {
    const datas = Array.from({ length: 6 }, (_, diaIdx) => {
      const data = new Date(cursor);
      data.setDate(cursor.getDate() + diaIdx);
      return data;
    });
    semanas.push({
      key: `tour-${mes}-${indice}`,
      periodo: `Semana ${indice}`,
      datas,
      dias: Object.fromEntries(DIAS.map((dia) => [dia, "Aula 1"])),
      ementas: "Frações e resolução de problemas.",
    });
  }

  return semanas;
}

export default function CalendarTourDemo({ onBack, onTourInteraction }) {
  const meses = useMemo(() => criarMeses(), []);
  const [mesIdx, setMesIdx] = useState(2);
  const [unidadeSelecionada, setUnidadeSelecionada] = useState("");
  const [turmaSelecionada, setTurmaSelecionada] = useState("");
  const [serie, setSerie] = useState("");
  const [diaSelecionado, setDiaSelecionado] = useState(null);
  const semanas = useMemo(() => criarSemanas(meses[mesIdx].m), [meses, mesIdx]);
  const opcoesDaUnidade = unidadeSelecionada
    ? OPCOES_TOUR.filter((opcao) => opcao.unidade === unidadeSelecionada)
    : OPCOES_TOUR;

  function trocarUnidade(unidade) {
    setUnidadeSelecionada(unidade);
    setTurmaSelecionada("");
    setSerie("");
    onTourInteraction?.("unidade");
  }

  function trocarTurma(turma) {
    const opcao = opcoesDaUnidade.find((item) => item.turma === turma);
    setTurmaSelecionada(turma);
    setSerie(opcao?.serie || "");
    onTourInteraction?.("turma");
  }

  const isDiaLetivo = (data) => data.getMonth() === meses[mesIdx].m && data.getDay() > 0 && data.getDay() < 6;

  return (
    <div className="min-h-screen bg-[#F1F2F4] flex flex-col font-sans relative overflow-hidden">
      <CalendarHeader
        onBack={onBack}
        mesIdx={mesIdx}
        setMesIdx={setMesIdx}
        meses={meses}
        user={{ uid: "tour-demo" }}
        abas={[]}
        opcoesProfessor={OPCOES_TOUR}
        opcoesDaUnidade={opcoesDaUnidade}
        unidadesProfessor={UNIDADES_TOUR}
        unidadeSelecionada={unidadeSelecionada}
        setUnidadeSelecionada={setUnidadeSelecionada}
        onUnidadeChange={trocarUnidade}
        turmaSelecionada={turmaSelecionada}
        setTurmaSelecionada={setTurmaSelecionada}
        onTurmaChange={trocarTurma}
        serie={serie}
        setSerie={setSerie}
        mostrarSeletor
        tourDemo
      />

      <div className="flex-1 grid lg:grid-cols-[1.3fr_1fr] gap-8 max-w-[1400px] mx-auto p-6 pt-15 w-full items-start relative z-10">
        <div className="flex flex-col gap-6">
          <div className="flex flex-col items-start pb-2">
            <h1 className="text-[40px] sm:text-[56px] font-black tracking-[-0.04em] leading-[0.9] text-[#111111] uppercase transform -rotate-1">
              Calendário
            </h1>
            <h2 className="text-[40px] sm:text-[56px] font-black tracking-[-0.04em] leading-[0.9] uppercase transform rotate-1 mt-2 ml-2">
              <span className="bg-pensi-yellow px-3 py-1 inline-block text-[#111111]">
                Escolar.
              </span>
            </h2>
          </div>

          <div className="bg-white rounded-[32px] border border-gray-100 shadow-sm p-6">
            <CalendarGrid
              weeks={semanas}
              mesSelecionado={meses[mesIdx]}
              diaSelecionado={diaSelecionado}
              onDayClick={(weekIdx, diaIdx) => setDiaSelecionado({ weekIdx, diaIdx })}
              isDiaLetivo={isDiaLetivo}
              turmaSelecionada={turmaSelecionada}
              serie={serie}
              unidadeSelecionada={unidadeSelecionada}
            />
          </div>
        </div>

        <aside className="sticky top-28 max-h-[calc(100vh-8rem)] overflow-y-auto">
          <CalendarDetailPanel
            semData={diaSelecionado ? semanas[diaSelecionado.weekIdx] : null}
            diaIdx={diaSelecionado?.diaIdx}
            weekIdx={diaSelecionado?.weekIdx}
            currentModelo="aula"
            currentAulas={{ 1: [{ tema: "Frações", expectativas: "Reconhecer e comparar frações." }] }}
            currentCaps={{}}
            currentSemanas={{}}
            currentAulaIdx={{}}
            checksSet={new Set()}
            checksDocumentos={[]}
            onCheck={() => {}}
            disciplinaAtualKey="matematica"
            currentSheetName={turmaSelecionada}
            unidadeSelecionada={unidadeSelecionada}
            isDiaLetivo={isDiaLetivo}
            turmaSelecionada={turmaSelecionada}
            serie={serie}
            podeRegistrarChecks={false}
          />
        </aside>
      </div>
    </div>
  );
}
