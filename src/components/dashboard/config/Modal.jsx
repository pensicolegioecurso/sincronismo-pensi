import { FileText, X } from "lucide-react";
import { BottomSheetCloseContext, useBottomSheet } from "../../../hooks/useBottomSheet";
import BottomSheetHandle from "../BottomSheetHandle";

export default function Modal({ titulo, children, onClose, tamanho = "max-w-xl", cabecalhoClaro = false, inline = false, icon: Icon = FileText }) {
  const { closing, close } = useBottomSheet(onClose, 280, !inline);
  if (inline) {
    return (
      <BottomSheetCloseContext.Provider value={close}>
        <section className="mx-auto w-full max-w-[1100px] bg-white">
          <div className="flex items-center justify-between border-b border-gray-100 bg-white px-4 py-4 text-gray-950 sm:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gray-100 text-gray-800"><Icon size={19} /></span>
              <h3 className="truncate text-base font-semibold tracking-tight">{titulo}</h3>
            </div>
            <button type="button" onClick={close} className="rounded-lg p-2 text-gray-500 transition hover:bg-gray-100 hover:text-gray-950" aria-label="Fechar">
              <X size={16} />
            </button>
          </div>
          <div className="min-h-0 overflow-y-auto px-4 pb-8 sm:px-8">{children}</div>
        </section>
      </BottomSheetCloseContext.Provider>
    );
  }

  return (
    <div className={`bottom-sheet-backdrop fixed inset-0 z-[100] flex items-end justify-center bg-gray-950/35 backdrop-blur-sm ${closing ? "is-closing" : ""}`} onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}>
      <BottomSheetCloseContext.Provider value={close}><div className={`bottom-sheet-panel flex max-h-[94dvh] w-full ${tamanho} flex-col overflow-hidden rounded-t-[28px] border border-gray-100 bg-white font-sans shadow-[0_-12px_40px_rgba(0,0,0,0.12)] ${closing ? "is-closing" : ""}`}>
        <BottomSheetHandle onClose={close} />
        <div className="flex items-center justify-between border-b border-gray-100 bg-white px-5 py-4 text-gray-950">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gray-100 text-gray-800"><Icon size={19} /></span>
            <h3 className="truncate text-base font-semibold tracking-tight">{titulo}</h3>
          </div>
          <button type="button" onClick={close} className="rounded-lg p-2 text-gray-500 transition hover:bg-gray-100 hover:text-gray-950" aria-label="Fechar">
            <X size={16} />
          </button>
        </div>
        <div className="min-h-0 overflow-y-auto pb-[env(safe-area-inset-bottom)]">{children}</div>
      </div></BottomSheetCloseContext.Provider>
    </div>
  );
}
