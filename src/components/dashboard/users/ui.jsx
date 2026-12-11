// Classes e constantes compartilhadas pela área de Usuários

export const inputClass =
  "min-h-12 w-full rounded-xl border border-gray-200 bg-[#f7f7f7] px-4 py-3 text-sm font-normal text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-gray-400 focus:bg-white focus:ring-2 focus:ring-gray-100";

export const labelClass =
  "mb-2 block text-sm font-medium text-gray-700";

export const btnPrimary =
  "flex min-h-11 items-center justify-center gap-2 rounded-xl bg-gray-900 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-50";

export const btnSecondary =
  "flex min-h-11 items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-5 py-3 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50";

export const btnDanger =
  "flex items-center justify-center gap-2 rounded-xl bg-rose-500 px-5 py-3 text-[11px] font-black uppercase tracking-wide text-white shadow-sm transition hover:bg-rose-600 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50";

export const panelClass = "rounded-xl border border-gray-200 bg-[#f8f8f8] p-5";

export const optionClass = (ativo) =>
  `flex cursor-pointer items-center gap-3 rounded-xl border p-3 transition ${
    ativo
      ? "border-gray-900 bg-gray-100"
      : "border-gray-200 bg-white hover:border-gray-400"
  }`;

export const chipClass = (ativo) =>
  `rounded-full border px-3.5 py-2 text-sm font-medium transition ${
    ativo
      ? "border-gray-900 bg-gray-900 text-white"
      : "border-gray-200 bg-white text-gray-600 hover:border-gray-400"
  }`;

export const CARGOS = {
  diretor: ["Diretor", "bg-violet-100 text-violet-800"],
  coordenador: ["Coordenador", "bg-indigo-100 text-indigo-800"],
  nucleo: ["Núcleo", "bg-sky-100 text-sky-800"],
  professor: ["Professor", "bg-emerald-100 text-emerald-800"],
  regional: ["Regional", "bg-orange-100 text-orange-800"],
  admin: ["Admin", "bg-rose-100 text-rose-800"],
};