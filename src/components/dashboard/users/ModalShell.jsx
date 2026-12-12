import { useEffect } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { BottomSheetCloseContext, useBottomSheet } from "../../../hooks/useBottomSheet";
import BottomSheetHandle from "../BottomSheetHandle";

/**
 * Casca padrão de TODOS os modais.
 * - Renderiza em document.body (portal) com z-index máximo: cobre navbar, sidebar, tudo.
 * - Bolinhas de navegador iguais ao AuthCard.
 * - Trava o scroll da página e fecha com ESC / clique fora.
 */
export default function ModalShell({
  title,
  subtitle,
  icon: Icon,
  onClose,
  maxWidth = "max-w-xl",
  role = "dialog",
  footer,
  children,
  inline = false,
  embedded = false,
}) {
  const { closing, close } = useBottomSheet(onClose, 280, !inline);
  useEffect(() => {
    if (inline) return undefined;
    const aoTeclar = (e) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", aoTeclar);

    return () => {
      window.removeEventListener("keydown", aoTeclar);
    };
  }, [close, inline]);

  if (inline) {
    return (
      <BottomSheetCloseContext.Provider value={close}>
        {embedded ? children : <section role="region" aria-label={title} className="mx-auto w-full max-w-[1100px] bg-white">
          <header className="relative border-b border-gray-100 px-4 pb-4 pt-5 sm:px-8">
            <button type="button" onClick={close} aria-label="Voltar" className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full text-gray-400 transition hover:bg-gray-100 hover:text-black sm:right-8">
              <X size={18} />
            </button>
            <div className="flex items-center gap-3 pr-12">
              {Icon && <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gray-100 text-gray-800"><Icon size={20} strokeWidth={2} /></div>}
              <div className="min-w-0">
                <h2 className="text-lg font-semibold leading-tight tracking-tight text-gray-900">{title}</h2>
                {subtitle && <p className="mt-0.5 truncate text-xs font-medium text-gray-500">{subtitle}</p>}
              </div>
            </div>
          </header>
          <div className="px-4 py-5 sm:px-8">{children}</div>
          {footer && <footer className="border-t border-gray-100 bg-white px-4 py-4 sm:px-8">{footer}</footer>}
        </section>}
      </BottomSheetCloseContext.Provider>
    );
  }

  return createPortal(
    <div
      className={`bottom-sheet-backdrop fixed inset-0 z-[2147483000] flex items-end justify-center bg-gray-950/35 backdrop-blur-sm ${closing ? "is-closing" : ""}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <BottomSheetCloseContext.Provider value={close}><section
        role={role}
        aria-modal="true"
        aria-label={title}
        className={`bottom-sheet-panel relative flex max-h-[94dvh] w-full ${maxWidth} flex-col overflow-hidden rounded-t-[28px] border border-gray-100 bg-white font-sans shadow-[0_-12px_40px_rgba(0,0,0,0.12)] ${closing ? "is-closing" : ""}`}
      >
        <BottomSheetHandle onClose={close} />
        <button
          type="button"
          onClick={close}
          aria-label="Fechar"
          className="absolute right-5 top-4 flex h-9 w-9 items-center justify-center rounded-full text-gray-400 transition hover:bg-gray-100 hover:text-black"
        >
          <X size={18} />
        </button>

        <header className="shrink-0 border-b border-gray-100 px-6 pb-4 pt-6 sm:px-8">
          <div className="flex items-center gap-3">
            {Icon && (
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gray-100 text-gray-800">
                <Icon size={20} strokeWidth={2} />
              </div>
            )}
            <div className="min-w-0">
              <h2 className="text-lg font-semibold leading-tight tracking-tight text-gray-900">
                {title}
              </h2>
              {subtitle && (
                <p className="mt-0.5 truncate text-xs font-medium text-gray-500">
                  {subtitle}
                </p>
              )}
            </div>
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-[max(24px,env(safe-area-inset-bottom))] sm:px-8">{children}</div>

        {footer && (
          <footer className="shrink-0 border-t border-gray-100 bg-white px-6 py-4 sm:px-8">
            {footer}
          </footer>
        )}
      </section></BottomSheetCloseContext.Provider>
    </div>,
    document.body
  );
}
