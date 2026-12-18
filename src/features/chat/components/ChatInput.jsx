import { useState } from "react";
import { ArrowUp } from "lucide-react";

export function ChatInput({ onSend, disabled }) {
  const [texto, setTexto] = useState("");

  const enviar = () => {
    if (!texto.trim()) return;
    onSend(texto);
    setTexto("");
  };

  return (
    <div className="relative w-full flex items-center bg-white border border-gray-200 rounded-[24px] shadow-sm focus-within:border-gray-300 focus-within:ring-4 focus-within:ring-gray-100 transition-all p-2 pl-4">
      
      {/* Ícone de Asterisco */}
      <div className="shrink-0 mr-3 flex items-center justify-center">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M12 2L13.5 8.5L20 10L13.5 11.5L12 18L10.5 11.5L4 10L10.5 8.5L12 2Z" fill="#E5E7EB"/>
          <circle cx="18" cy="6" r="2" fill="#E5E7EB"/>
          <circle cx="6" cy="18" r="2" fill="#E5E7EB"/>
          <circle cx="18" cy="18" r="1.5" fill="#E5E7EB"/>
          <circle cx="6" cy="6" r="1.5" fill="#E5E7EB"/>
        </svg>
      </div>

      <textarea
        className="w-full bg-transparent text-[15px] font-medium text-gray-900 outline-none resize-none py-2 placeholder:text-gray-400"
        placeholder="Digite o número da opção..."
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            enviar();
          }
        }}
        rows={1}
        style={{ minHeight: "24px", maxHeight: "120px" }}
      />
      
      <button
        className="shrink-0 ml-2 flex h-10 w-10 items-center justify-center rounded-full bg-[#111] text-white hover:bg-black transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
        onClick={enviar}
        disabled={disabled || !texto.trim()}
        aria-label="Enviar"
      >
        <ArrowUp size={18} />
      </button>
    </div>
  );
}