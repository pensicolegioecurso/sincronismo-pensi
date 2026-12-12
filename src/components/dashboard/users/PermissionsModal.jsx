import { useState } from "react";
import { ShieldCheck, Check } from "lucide-react";
import ModalShell from "./ModalShell";
import { useBottomSheetClose } from "../../../hooks/useBottomSheet";
import { btnPrimary, btnSecondary, optionClass } from "./ui";

const CARGOS_ATRIBUIVEIS = [
  { id: "diretor", label: "Diretor" },
  { id: "coordenador", label: "Coordenador" },
  { id: "nucleo", label: "Núcleo" },
  { id: "regional", label: "Regional" },
  { id: "professor", label: "Professor" },
];

export default function PermissionsModal({ user, processando, onClose, onSave }) {
  const closeSheet = useBottomSheetClose(onClose);
  const sanitizados = (user.cargos || []).filter((cargo) =>
    CARGOS_ATRIBUIVEIS.some((item) => item.id === cargo)
  );

  const [cargosTemp, setCargosTemp] = useState(
    sanitizados.length ? sanitizados : ["professor"]
  );

  const handleSave = async () => {
    const naoEditaveis = (user.cargos || []).filter(
      (cargo) => !CARGOS_ATRIBUIVEIS.some((item) => item.id === cargo)
    );
    if (await onSave([...new Set([...naoEditaveis, ...cargosTemp])])) closeSheet();
  };

  return (
    <ModalShell
      title="Permissões"
      subtitle={user.nome}
      icon={ShieldCheck}
      maxWidth="max-w-xl"
      onClose={closeSheet}
      footer={
        <div className="flex gap-2">
          <button type="button" onClick={closeSheet} className={`${btnSecondary} flex-1`}>
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={processando}
            className={`${btnPrimary} flex-1`}
          >
            {processando ? "Salvando..." : (<><Check size={15} strokeWidth={3} /> Salvar</>)}
          </button>
        </div>
      }
    >
      <div className="space-y-5 py-5">
        <section className="rounded-2xl border border-gray-200 bg-gray-50/70 p-4 sm:p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-gray-900">Cargos disponíveis</h3>
              <p className="mt-1 text-xs text-gray-500">Escolha os acessos que este usuário poderá ter.</p>
            </div>
            <span className="rounded-full bg-white px-3 py-1.5 text-xs font-medium text-gray-600 ring-1 ring-gray-200">
              {cargosTemp.length} {cargosTemp.length === 1 ? "cargo" : "cargos"}
            </span>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {CARGOS_ATRIBUIVEIS.map((cargo) => {
              const selecionado = cargosTemp.includes(cargo.id);
              return (
                <label
                  key={cargo.id}
                  className={`${optionClass(selecionado)} min-h-14 px-4 ${
                    selecionado ? "border-gray-300 bg-white shadow-sm" : "bg-white"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={selecionado}
                    onChange={() =>
                      setCargosTemp((atual) =>
                        selecionado ? atual.filter((i) => i !== cargo.id) : [...atual, cargo.id]
                      )
                    }
                    className="h-4 w-4 accent-black"
                  />
                  <span className="flex-1 text-sm font-medium text-gray-800">{cargo.label}</span>
                  {selecionado && <Check size={16} strokeWidth={3} className="text-emerald-600" />}
                </label>
              );
            })}
          </div>
        </section>
      </div>
    </ModalShell>
  );
}
