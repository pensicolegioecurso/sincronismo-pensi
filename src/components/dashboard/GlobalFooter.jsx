import { Send } from "lucide-react";

export default function GlobalFooter() {
  return (
    <div className="flex h-full w-full items-start justify-end gap-4 px-6 pt-2 text-[11px] font-medium text-gray-500">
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