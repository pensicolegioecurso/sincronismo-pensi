
import { CheckCircle2, Clock, AlertCircle } from "lucide-react";

const TABS = [
  {
    id: "pendente",
    label: "Pendentes",
    icon: Clock,
    texto: "text-red-700",
  },
  {
    id: "feito",
    label: "Realizadas",
    icon: CheckCircle2,
    texto: "text-green-700",
  },
  {
    id: "justificado",
    label: "Justificadas",
    icon: AlertCircle,
    texto: "text-yellow-700",
  },
];

export default function ProfileTabs({ abaAtiva, setAbaAtiva, counts }) {
  return (
    <div className="grid grid-cols-3 gap-2 sm:gap-3">
      {TABS.map((tab) => {
        const Icon = tab.icon;
        const ativa = abaAtiva === tab.id;

        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => setAbaAtiva(tab.id)}
            className={`flex min-w-0 flex-col items-center justify-center gap-2 rounded-xl border px-1 py-3 transition-colors sm:flex-row sm:gap-2 ${
              ativa
                ? "border-amber-300 bg-amber-50"
                : "border-gray-200 bg-white hover:bg-gray-50"
            }`}
          >
            <Icon
              size={19}
              strokeWidth={2.5}
              className={`shrink-0 ${ativa ? "text-gray-950" : "text-gray-500"}`}
            />

            <div className="min-w-0 text-center sm:text-left">
              <span className="block truncate text-[9px] font-semibold text-gray-700 sm:text-[10px]">
                {tab.label}
              </span>

              <span className="mt-0.5 block text-base font-semibold leading-none tabular-nums text-gray-950 sm:text-lg">
                {counts[tab.id] ?? 0}
              </span>
            </div>
          </button>
        );
      })}
    </div>
  );
}
