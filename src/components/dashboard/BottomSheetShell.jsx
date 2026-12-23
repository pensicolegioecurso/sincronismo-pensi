import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { BottomSheetCloseContext, useBottomSheet } from "../../hooks/useBottomSheet";
import BottomSheetHandle from "./BottomSheetHandle";

export default function BottomSheetShell({
  title,
  description,
  icon: Icon,
  onClose,
  onCloseButton,
  headerAction,
  children,
  footer,
  maxWidth = "max-w-xl",
  minHeight = "",
  contentClassName = "px-5 py-5 sm:px-7",
  dismissible = true,
  open = true,
}) {
  const { closing, close } = useBottomSheet(onClose, 280, open);

  if (!open) return null;

  return createPortal(
    <div
      className={`bottom-sheet-backdrop fixed inset-0 z-[2147483000] flex items-end justify-center bg-gray-950/35 backdrop-blur-sm ${closing ? "is-closing" : ""}`}
      onMouseDown={(event) => {
        if (dismissible && event.target === event.currentTarget) close();
      }}
    >
      <BottomSheetCloseContext.Provider value={close}>
        <section
          role="dialog"
          aria-modal="true"
          aria-label={title}
          className={`bottom-sheet-panel flex max-h-[94dvh] w-full ${maxWidth} ${minHeight} flex-col overflow-hidden rounded-t-[28px] border border-gray-100 bg-white font-sans shadow-[0_-12px_40px_rgba(0,0,0,0.12)] ${closing ? "is-closing" : ""}`}
        >
          {dismissible && <BottomSheetHandle onClose={close} />}
          <header className="flex shrink-0 items-start gap-3 border-b border-gray-100 px-5 pb-4 pt-3 sm:px-7">
            {Icon && (
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gray-100 text-gray-800">
                <Icon size={20} strokeWidth={2} />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <h2 className="text-lg font-semibold leading-tight tracking-tight text-gray-950">{title}</h2>
              {description && <p className="mt-1 text-sm leading-5 text-gray-500">{description}</p>}
            </div>
            {headerAction}
            {dismissible && (
              <button
                type="button"
                onClick={onCloseButton || close}
                aria-label="Fechar"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-gray-500 transition hover:bg-gray-100 hover:text-gray-900"
              >
                <X size={18} />
              </button>
            )}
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
