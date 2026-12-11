import { createPortal } from "react-dom";
import { ChevronLeft, X } from "lucide-react";
import { BottomSheetCloseContext, useBottomSheet } from "../../hooks/useBottomSheet";

export default function BottomSheetShell({
  title,
  description,
  onClose,
  onBack,
  headerAction,
  children,
  footer,
  maxWidth = "max-w-3xl",
  contentClassName = "px-5 py-5 sm:px-7",
}) {
  const { closing, close } = useBottomSheet(onClose);

  return createPortal(
    <div
      className={`bottom-sheet-backdrop fixed inset-0 z-[2147483000] flex items-end justify-center bg-gray-950/35 backdrop-blur-sm ${closing ? "is-closing" : ""}`}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <BottomSheetCloseContext.Provider value={close}>
        <section
          role="dialog"
          aria-modal="true"
          aria-label={title}
          className={`bottom-sheet-panel flex max-h-[94dvh] w-full ${maxWidth} flex-col overflow-hidden rounded-t-[28px] border border-gray-100 bg-white shadow-[0_-12px_40px_rgba(0,0,0,0.12)] ${closing ? "is-closing" : ""}`}
        >
          <div className="flex shrink-0 justify-center pt-3" aria-hidden="true">
            <span className="h-1.5 w-12 rounded-full bg-gray-300" />
          </div>
          <header className="flex shrink-0 items-start gap-3 border-b border-gray-100 px-5 pb-4 pt-3 sm:px-7">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                aria-label="Voltar"
                className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-gray-500 transition hover:bg-gray-100 hover:text-gray-900"
              >
                <ChevronLeft size={18} />
              </button>
            )}
            <div className="min-w-0 flex-1">
              <h2 className="text-lg font-semibold leading-tight tracking-tight text-gray-950">{title}</h2>
              {description && <p className="mt-1 text-sm leading-5 text-gray-500">{description}</p>}
            </div>
            {headerAction}
            <button
              type="button"
              onClick={close}
              aria-label="Fechar"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-gray-500 transition hover:bg-gray-100 hover:text-gray-900"
            >
              <X size={18} />
            </button>
          </header>
          <div className={`min-h-0 flex-1 overflow-y-auto pb-[max(24px,env(safe-area-inset-bottom))] ${contentClassName}`}>
            {children}
          </div>
          {footer && <footer className="shrink-0 border-t border-gray-100 px-5 py-4 sm:px-7">{footer}</footer>}
        </section>
      </BottomSheetCloseContext.Provider>
    </div>,
    document.body
  );
}
