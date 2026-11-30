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
      className={`chat-modal-overlay ${closing ? "is-closing" : ""}`}
      onMouseDown={(e) => {
        if (e.target === overlayRef.current) close();
      }}
    >
      <div
        className={`chat-modal-panel ${closing ? "is-closing" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label="Assistente Sincronismos"
      >
        <ChatPage onClose={close} />
      </div>
    </div>,
    document.body
  );
}
