import { useRef } from "react";
import { createPortal } from "react-dom";
import ChatPage from "../ChatPage";
import { useBottomSheet } from "../../../hooks/useBottomSheet";

export function ChatModal({ aberto, onClose }) {
  const overlayRef = useRef(null);
  const { closing, close } = useBottomSheet(onClose, 280, aberto);

  if (!aberto) return null;

  return createPortal(
    <div
      ref={overlayRef}
      className={`fixed inset-0 z-[999] flex items-center justify-center bg-gray-950/40 backdrop-blur-sm ${closing ? "is-closing" : ""}`}
      onMouseDown={(e) => { if (e.target === overlayRef.current) close(); }}
    >
      <div
        className={`w-full max-w-[1000px] h-[85vh] bg-white rounded-2xl shadow-2xl overflow-hidden ${closing ? "is-closing" : ""}`}
      >
        <ChatPage onClose={close} />
      </div>
    </div>,
    document.body
  );
}