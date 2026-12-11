import { useEffect, useState } from "react";
import { AlertCircle, UserRound, FileSpreadsheet, CreditCard, UserPlus } from "lucide-react";

import ModalShell from "./ModalShell";
import { useBottomSheetClose } from "../../../hooks/useBottomSheet";
import ManualForm from "./ManualForm";
import CsvImport from "./CsvImport";
import CpfOnlyForm from "./CpfOnlyForm";

const ABAS = [
  { id: "cpf", label: "Somente CPF", icon: CreditCard },
  { id: "manual", label: "Cadastro manual", icon: UserRound },
  { id: "planilha", label: "Importar CSV", icon: FileSpreadsheet },
];

export default function CadastrarUsuario({ onClose, onSuccess, perfilAtivo, unidadesEscopo, inline = false, embedded = false }) {
  const closeSheet = useBottomSheetClose(onClose);
  const [abaAtiva, setAbaAtiva] = useState("cpf");
  const [erro, setErro] = useState("");
  const cargos = [...(perfilAtivo?.cargos || []), perfilAtivo?.cargo].filter(Boolean).map((cargo) => String(cargo).toLowerCase());
  const regional = cargos.includes("regional");
  const direcao = cargos.some((cargo) => ["diretor", "direcao", "coordenador"].includes(cargo));
  const abasVisiveis = regional || direcao ? ABAS.filter((aba) => aba.id !== "cpf") : ABAS;

  useEffect(() => {
    if (!abasVisiveis.some((aba) => aba.id === abaAtiva)) setAbaAtiva(abasVisiveis[0]?.id || "manual");
  }, [abaAtiva, abasVisiveis]);

  const trocarAba = (aba) => {
    setAbaAtiva(aba);
    setErro("");
  };

  return (
    <ModalShell
      title="Cadastrar usuário"
      subtitle="Novo acesso ao sistema Pensi"
      icon={UserPlus}
      maxWidth="max-w-2xl"
      onClose={closeSheet}
      inline={inline}
      embedded={embedded}
    >
      <div className="mb-6 flex flex-wrap border-b border-gray-200">
        {abasVisiveis.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => trocarAba(id)}
            className={`flex min-h-12 flex-1 items-center justify-center gap-2 border-b-2 px-3 py-3 text-sm font-medium transition-colors ${
              abaAtiva === id ? "border-gray-900 text-gray-900" : "border-transparent text-gray-500 hover:text-gray-800"
            }`}
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span className="truncate">{label}</span>
          </button>
        ))}
      </div>

      {erro && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <p className="text-xs font-bold text-rose-800">{erro}</p>
        </div>
      )}

      {abaAtiva === "cpf" && <CpfOnlyForm onClose={closeSheet} onSuccess={onSuccess} setErro={setErro} />}

      {abaAtiva === "manual" && (
        <ManualForm
          onClose={closeSheet}
          onSuccess={onSuccess}
          perfilAtivo={perfilAtivo}
          unidadesEscopo={unidadesEscopo}
          setErro={setErro}
        />
      )}

      {abaAtiva === "planilha" && <CsvImport onClose={closeSheet} onSuccess={onSuccess} setErro={setErro} perfilAtivo={perfilAtivo} unidadesEscopo={unidadesEscopo} />}
    </ModalShell>
  );
}
