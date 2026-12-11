import { useRef, useEffect } from "react";
import { ChevronDown, ArrowUpRight, Bot } from "lucide-react";
import { ChatMessage } from "./components/ChatMessage";
import { ChatInput } from "./components/ChatInput";
import { TypingIndicator } from "./components/TypingIndicator";
import { SuggestionChips } from "./components/SuggestionChips";
import { useChatEngine } from "./hooks/useChatEngine";
import { useChatContext } from "./hooks/useChatContext";
import { SUGESTOES_INICIAIS } from "./data/sugestoes";

export default function ChatPage({ onClose }) {
  const ctx = useChatContext();
  const { messages, send, typing, reset } = useChatEngine(ctx);
  const scrollRef = useRef(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [messages, typing]);

  const isTelaInicial = messages.length === 0;

  return (
    // h-full absoluto para preencher exatamente o card do dashboard
        <div className="flex flex-col w-full h-[700px] bg-white relative">
      
      {/* Header Fixo */}
      <header className="flex items-center justify-between px-6 py-4 shrink-0 border-b border-gray-100">
        <div className="flex items-center gap-2 text-[15px] font-semibold text-gray-800 hover:bg-gray-50 px-2 py-1 -ml-2 rounded-lg transition-colors cursor-pointer">
          Nova conversa
          <ChevronDown size={16} className="text-gray-500" />
        </div>
        {onClose && (
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 transition-colors" aria-label="Fechar">
            <ArrowUpRight size={18} />
          </button>
        )}
      </header>

      {/* Área de Mensagens: flex-1 faz ela ocupar TODO o espaço restante, e o overflow-y-auto faz o scroll interno */}
      <main 
        className={`flex-1 w-full overflow-y-auto ${isTelaInicial ? "flex flex-col items-center justify-center" : ""}`} 
        ref={scrollRef}
      >
        {isTelaInicial ? (
          
          /* TELA INICIAL */
          <div className="w-full max-w-[800px] px-4 flex flex-col items-center pb-20">
            <div className="mb-10 flex h-20 w-20 items-center justify-center rounded-3xl bg-gray-50 border border-gray-100 shadow-sm">
              <Bot size={40} className="text-[#111]" strokeWidth={1.5} />
            </div>

            <div className="w-full">
              <ChatInput onSend={send} disabled={typing} />
            </div>

            <div className="w-full mt-6 flex justify-center">
              <SuggestionChips sugestoes={SUGESTOES_INICIAIS} onPick={send} />
            </div>
          </div>

        ) : (
          
          /* TELA DE CONVERSA */
          <div className="w-full max-w-[800px] mx-auto py-8 px-4 flex flex-col gap-6">
            {messages.map((m) => (
              <ChatMessage key={m.id} msg={m} onSugestao={send} />
            ))}
            {typing && <TypingIndicator />}
          </div>

        )}
      </main>

      {/* Rodapé do Input: shrink-0 garante que ele NUNCA será esmagado e fica no fundo do chat */}
      {!isTelaInicial && (
        <div className="shrink-0 bg-white border-t border-gray-100 p-4 flex flex-col items-center">
          <div className="w-full max-w-[800px]">
              <button onClick={reset} className="text-xs font-medium text-gray-400 hover:text-gray-600 mb-2 ml-2">
                Limpar conversa
              </button>
              <ChatInput onSend={send} disabled={typing} />
          </div>
        </div>
      )}
    </div>
  );
}