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
      maxWidth="max-w-md"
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
      <div className="space-y-4">
        <div>
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-[10px] font-black uppercase tracking-wide text-gray-500">
              Cargos disponíveis
            </h3>
            <span className="text-[10px] font-bold text-gray-400">
              {cargosTemp.length} selecionado(s)
            </span>
          </div>

          <div className="space-y-2">
            {CARGOS_ATRIBUIVEIS.map((cargo) => {
              const selecionado = cargosTemp.includes(cargo.id);
              return (
                <label key={cargo.id} className={optionClass(selecionado)}>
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
                  <span className="flex-1 text-sm font-bold text-gray-900">{cargo.label}</span>
                  {selecionado && <Check size={16} strokeWidth={3} className="text-emerald-600" />}
                </label>
              );
            })}
          </div>
        </div>
      </div>
    </ModalShell>
  );
}
