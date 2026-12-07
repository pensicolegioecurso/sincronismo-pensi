import { useEffect, useState } from "react";
import { BookOpen } from "lucide-react";
import Modal from "./Modal";
import Field from "./Field";
import { cadastrarMateria, popularBaseMaterias } from "../../../services/materias";

export default function MateriasModal({ onClose }) {
  const [nome, setNome] = useState("");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    popularBaseMaterias().catch((error) => {
      console.error("Erro ao preparar catálogo de matérias:", error);
      setErro("Não foi possível carregar o catálogo de matérias.");
    });
  }, []);

  async function salvar(event) {
    event.preventDefault();
    setErro("");
    setSalvando(true);
    try {
      await cadastrarMateria(nome);
      setNome("");
    } catch (error) {
      setErro(error.message || "Não foi possível cadastrar a matéria.");
    } finally {
      setSalvando(false);
    }
  }

  return <Modal titulo="Cadastrar matéria" tamanho="max-w-md" onClose={onClose}>
    <div className="p-5">
      <form onSubmit={salvar} className="space-y-4 rounded-2xl bg-gray-50 p-4">
        <div className="flex items-center gap-2"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white text-gray-700"><BookOpen size={17} /></span><div><h3 className="text-xs font-semibold">Cadastrar matéria</h3><p className="text-[10px] text-gray-500">Aparecerá nas listas de cadastro e planejamento.</p></div></div>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end"><Field label="Nome da matéria"><input value={nome} onChange={(event) => setNome(event.target.value)} placeholder="Ex.: Química" className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm font-medium outline-none focus:border-gray-400" /></Field><button disabled={salvando || !nome.trim()} className="rounded-xl bg-black px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-gray-800 disabled:opacity-50">{salvando ? "Salvando..." : "Cadastrar"}</button></div>
      </form>
      {erro && <p className="rounded-lg bg-red-50 p-2 text-xs font-medium text-red-700">{erro}</p>}
    </div>
  </Modal>;
}
