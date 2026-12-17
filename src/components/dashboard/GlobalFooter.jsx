import { Send } from "lucide-react";

export default function GlobalFooter() {
  return (
    <div className="flex h-full w-full flex-wrap items-start justify-end gap-x-4 gap-y-2 px-6 pt-2 text-[11px] font-medium text-gray-500">
        <a href="/termos" target="_blank" rel="noreferrer" className="hover:text-gray-900">Termos de Uso</a>
        <a href="/privacidade" target="_blank" rel="noreferrer" className="hover:text-gray-900">Política de Privacidade</a>
        <span className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
          Online
        </span>
        <span className="flex items-center gap-1.5">
          <Send size={10} /> v1.0.0
        </span>
    </div>
  );
}