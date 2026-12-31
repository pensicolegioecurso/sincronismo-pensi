import { useEffect, useState } from "react";
import { BookOpen } from "lucide-react";
import Modal from "./Modal";
import Field from "./Field";
import { cadastrarMateria, popularBaseMaterias } from "../../../services/materias";
import { obterAnoLetivoAtual } from "../../../utils/anoLetivo";
import { useAnosLetivos } from "../../../hooks/useAnosLetivos";

export default function MateriasModal({
  onClose,
  inline = false,
  embedded = false,
  anoLetivo = obterAnoLetivoAtual(),
  onAnoLetivoChange,
}) {
  const [nome, setNome] = useState("");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const { anosLetivos, carregandoAnos, erroAnos } = useAnosLetivos();

  useEffect(() => {
    if (carregandoAnos || !anosLetivos.includes(anoLetivo)) return;
    popularBaseMaterias(anoLetivo).catch((error) => {
      console.error("Erro ao preparar catálogo de matérias:", error);
      setErro("Não foi possível carregar o catálogo de matérias.");
    });
  }, [anoLetivo, anosLetivos, carregandoAnos]);

  async function salvar(event) {
    event.preventDefault();
    setErro("");
    if (!anosLetivos.includes(anoLetivo)) {
      setErro(erroAnos || "Selecione um ano com calendário cadastrado.");
      return;
    }
    setSalvando(true);
    try {
      await cadastrarMateria(nome, anoLetivo);
      setNome("");
    } catch (error) {
      setErro(error.message || "Não foi possível cadastrar a matéria.");
    } finally {
      setSalvando(false);
    }
  }

  const conteudo = (
    <div className={embedded ? "w-full" : "p-5"}>
      <form
        onSubmit={salvar}
        className={embedded
          ? "grid w-full items-end gap-4 md:grid-cols-[minmax(0,1fr)_auto]"
          : "space-y-4 rounded-2xl bg-gray-50 p-4"}
      >
        {onAnoLetivoChange && (
          <Field label="Ano letivo">
            <select
              value={anoLetivo}
              onChange={(event) => onAnoLetivoChange(event.target.value)}
              disabled={carregandoAnos || anosLetivos.length === 0}
              className="min-h-12 w-full rounded-xl border border-gray-200 bg-[#f7f7f7] px-4 py-3 text-sm text-gray-900 outline-none"
            >
              {anosLetivos.length === 0 && <option value="">{carregandoAnos ? "Carregando anos…" : erroAnos || "Nenhum calendário cadastrado"}</option>}
              {anosLetivos.map((ano) =>
                <option key={ano} value={ano}>{ano}</option>
              )}
            </select>
          </Field>
        )}
        {!embedded && <div className="flex items-center gap-2"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white text-gray-700"><BookOpen size={17} /></span><div><h3 className="text-xs font-semibold">Cadastrar matéria · {anoLetivo}</h3><p className="text-[10px] text-gray-500">Aparecerá nas listas de cadastro e planejamento deste ano.</p></div></div>}
        <Field label="Nome da matéria">
          <input
            value={nome}
            onChange={(event) => setNome(event.target.value)}
            placeholder="Ex.: Química"
            className="min-h-12 w-full rounded-xl border border-gray-200 bg-[#f7f7f7] px-4 py-3 text-sm text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-gray-400 focus:bg-white focus:ring-2 focus:ring-gray-100"
          />
        </Field>
        <button
          disabled={salvando || !nome.trim()}
          className="min-h-11 rounded-xl bg-gray-900 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {salvando ? "Salvando..." : "Cadastrar matéria"}
        </button>
      </form>
      {erro && <p className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700">{erro}</p>}
    </div>
  );

  if (embedded) return conteudo;

  return <Modal titulo="Cadastrar matéria" tamanho="max-w-xl" onClose={onClose} inline={inline} icon={BookOpen}>{conteudo}</Modal>;
}
