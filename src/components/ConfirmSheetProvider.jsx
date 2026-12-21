import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, X } from "lucide-react";
import { useBottomSheet } from "../hooks/useBottomSheet";
import BottomSheetHandle from "./dashboard/BottomSheetHandle";

const ConfirmSheetContext = createContext(null);

export function confirmarAcao(opcoes) {
  return new Promise((resolve) => {
    window.dispatchEvent(new CustomEvent("pensi:confirm-sheet", { detail: { opcoes, resolve } }));
  });
}

export function informarUsuario(message, title = "Aviso") {
  return new Promise((resolve) => {
    window.dispatchEvent(new CustomEvent("pensi:confirm-sheet", { detail: { opcoes: { title, message, notice: true, confirmLabel: "Entendi" }, resolve } }));
  });
}

export function useConfirmSheet() {
  const confirm = useContext(ConfirmSheetContext);
  if (!confirm) throw new Error("useConfirmSheet precisa estar dentro de ConfirmSheetProvider.");
  return confirm;
}

export default function ConfirmSheetProvider({ children }) {
  const [pedido, setPedido] = useState(null);
  const resolver = useRef(null);
  const resultado = useRef(false);
  const finalizar = useCallback(() => {
    setPedido(null);
    resolver.current?.(resultado.current);
    resolver.current = null;
  }, []);
  const { closing, close } = useBottomSheet(finalizar, 280, !!pedido);

  const confirmar = useCallback((opcoes) => new Promise((resolve) => {
    resultado.current = false;
    resolver.current = resolve;
    setPedido(typeof opcoes === "string" ? { message: opcoes } : opcoes);
  }), []);

  useEffect(() => {
    const receberPedido = (event) => {
      resultado.current = false;
      resolver.current = event.detail.resolve;
      setPedido(typeof event.detail.opcoes === "string" ? { message: event.detail.opcoes } : event.detail.opcoes);
    };
    window.addEventListener("pensi:confirm-sheet", receberPedido);
    return () => window.removeEventListener("pensi:confirm-sheet", receberPedido);
  }, []);

  const resolverPedido = (valor) => {
    resultado.current = valor;
    close();
  };

  return (
    <ConfirmSheetContext.Provider value={confirmar}>
      {children}
      {pedido && typeof document !== "undefined" && createPortal(
        <div className={`bottom-sheet-backdrop fixed inset-0 z-[2147483647] flex items-end justify-center bg-gray-950/35 backdrop-blur-sm ${closing ? "is-closing" : ""}`} onMouseDown={(event) => { if (event.target === event.currentTarget) resolverPedido(false); }}>
          <section role="alertdialog" aria-modal="true" aria-label={pedido.title || "Confirmar ação"} className={`bottom-sheet-panel w-full max-w-xl rounded-t-[28px] border border-gray-100 bg-white px-5 pb-[max(24px,env(safe-area-inset-bottom))] font-sans shadow-[0_-12px_40px_rgba(0,0,0,0.12)] sm:px-7 sm:pb-7 ${closing ? "is-closing" : ""}`}>
            <BottomSheetHandle onClose={() => resolverPedido(false)} />
            <header className="mt-2 flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gray-100 text-gray-800"><AlertTriangle size={19}/></span>
              <div className="min-w-0 flex-1"><h2 className="text-base font-semibold text-gray-950">{pedido.title || "Confirmar ação"}</h2><p className="mt-1 whitespace-pre-wrap text-sm leading-5 text-gray-600">{pedido.message || pedido.text}</p></div>
              <button type="button" onClick={() => resolverPedido(false)} aria-label="Fechar" className="rounded-lg p-2 text-gray-500 hover:bg-gray-100"><X size={18}/></button>
            </header>
            <footer className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              {!pedido.notice && <button type="button" onClick={() => resolverPedido(false)} className="rounded-xl px-4 py-3 text-sm font-semibold text-gray-700 transition hover:bg-gray-100">{pedido.cancelLabel || "Cancelar"}</button>}
              <button type="button" onClick={() => resolverPedido(true)} className={`rounded-xl px-4 py-3 text-sm font-semibold transition ${pedido.danger ? "bg-rose-600 text-white hover:bg-rose-700" : "bg-pensi-yellow text-gray-950 hover:brightness-95"}`}>{pedido.confirmLabel || "Confirmar"}</button>
            </footer>
          </section>
        </div>,
        document.body
      )}
    </ConfirmSheetContext.Provider>
  );
}
