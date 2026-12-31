import { useEffect, useMemo, useState } from "react";
import { BookOpen, Check, Search } from "lucide-react";
import { useMaterias } from "../../../hooks/useMaterias";
import ModalShell from "./ModalShell";
import { useBottomSheetClose } from "../../../hooks/useBottomSheet";
import { btnPrimary, btnSecondary, optionClass } from "./ui";
import { obterAnoLetivoAtual, obterValorPorAno } from "../../../utils/anoLetivo";
import { useAnosLetivos } from "../../../hooks/useAnosLetivos";

export default function SubjectsModal({ user, anoLetivo, processando, onClose, onSave }) {
  const closeSheet = useBottomSheetClose(onClose);
  const anoAtual = obterAnoLetivoAtual();
  const { anosLetivos, carregandoAnos, erroAnos } = useAnosLetivos();
  const [anoSelecionado, setAnoSelecionado] = useState(anoLetivo || anoAtual);
  const { materias } = useMaterias({ enabled: !carregandoAnos && anosLetivos.includes(anoSelecionado), anoLetivo: anoSelecionado });
  const [selecionadas, setSelecionadas] = useState(() => {
    const valor = obterValorPorAno(user.disciplinasPorAno, anoSelecionado, user.disciplinas);
    return Array.isArray(valor) ? valor : [];
  });
  const [busca, setBusca] = useState("");
  useEffect(() => {
    if (carregandoAnos) return;
    setAnoSelecionado((atual) => anosLetivos.includes(atual)
      ? atual
      : anosLetivos.includes(anoAtual)
        ? anoAtual
        : anosLetivos[anosLetivos.length - 1] || "");
  }, [carregandoAnos, anosLetivos, anoAtual]);
  useEffect(() => {
    const valor = obterValorPorAno(user.disciplinasPorAno, anoSelecionado, user.disciplinas);
    setSelecionadas(Array.isArray(valor) ? valor : []);
  }, [user, anoSelecionado]);
  const lista = useMemo(() => materias.filter((materia) =>
    `${materia.nome} ${materia.key}`.toLocaleLowerCase("pt-BR").includes(busca.trim().toLocaleLowerCase("pt-BR"))
  ), [materias, busca]);

  return <ModalShell title={`Matérias do professor · ${anoSelecionado}`} subtitle={user.nome} icon={BookOpen} maxWidth="max-w-xl" onClose={closeSheet}
    footer={<div className="flex gap-2"><button type="button" onClick={closeSheet} className={`${btnSecondary} flex-1`}>Cancelar</button><button type="button" disabled={processando || !anosLetivos.includes(anoSelecionado)} onClick={async () => { if (await onSave(selecionadas, anoSelecionado)) closeSheet(); }} className={`${btnPrimary} flex-1`}>{processando ? "Salvando…" : <><Check size={15} strokeWidth={3}/> Salvar matérias</>}</button></div>}>
    <label className="mb-4 block"><span className="mb-2 block text-xs font-bold uppercase text-gray-500">Ano letivo</span><select value={anoSelecionado} onChange={(event) => setAnoSelecionado(event.target.value)} disabled={carregandoAnos || anosLetivos.length === 0} className="min-h-12 w-full rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm font-semibold outline-none">{anosLetivos.length === 0 && <option value="">{carregandoAnos ? "Carregando anos…" : erroAnos || "Nenhum calendário cadastrado"}</option>}{anosLetivos.map((ano) => <option key={ano} value={ano}>{ano}</option>)}</select></label>
    <p className="mb-4 text-xs leading-relaxed text-gray-500">Selecione as matérias às quais este professor terá acesso. Os calendários disponíveis também precisam corresponder às unidades e séries das turmas dele.</p>
    <label className="mb-3 flex items-center gap-2 rounded-2xl bg-gray-100 px-4 py-3"><Search size={16} className="text-gray-400"/><input value={busca} onChange={(event) => setBusca(event.target.value)} placeholder="Buscar matéria" className="w-full bg-transparent text-sm outline-none"/></label>
    <div className="max-h-[48vh] space-y-2 overflow-y-auto pr-1">
      {lista.map((materia) => {
        const ativo = selecionadas.includes(materia.key);
        return <label key={materia.key} className={optionClass(ativo)}><input type="checkbox" checked={ativo} onChange={() => setSelecionadas((atual) => ativo ? atual.filter((key) => key !== materia.key) : [...atual, materia.key])} className="h-4 w-4 accent-black"/><span className="flex-1 text-sm font-bold text-gray-900">{materia.nome}</span>{ativo && <Check size={16} strokeWidth={3} className="text-emerald-600"/>}</label>;
      })}
      {!lista.length && <p className="py-8 text-center text-sm text-gray-400">Nenhuma matéria encontrada.</p>}
    </div>
  </ModalShell>;
}
