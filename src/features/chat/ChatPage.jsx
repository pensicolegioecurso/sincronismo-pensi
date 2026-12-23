import { useRef, useEffect } from "react";
import { ArrowUpRight, Bot } from "lucide-react";
import { ChatMessage } from "./components/ChatMessage";
import { ChatInput } from "./components/ChatInput";
import { TypingIndicator } from "./components/TypingIndicator";
import { useChatEngine } from "./hooks/useChatEngine";
import { useChatContext } from "./hooks/useChatContext";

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

  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-white" style={{ fontFamily: "inherit" }}>
      
      {/* Header Fixo */}
      <header className="flex items-center justify-between px-6 py-4 shrink-0 border-b border-gray-100">
        <div className="flex items-center gap-2 text-[15px] font-medium text-gray-800">
          <Bot size={21} strokeWidth={1.8} />
          <span>Conversar com o bot</span>
        </div>
        {onClose && (
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 transition-colors" aria-label="Fechar">
            <ArrowUpRight size={18} />
          </button>
        )}
      </header>

      <main
        className="min-h-0 flex-1 overflow-y-auto"
        ref={scrollRef}
      >
        <div className="mx-auto flex w-full max-w-[800px] flex-col gap-6 px-4 py-8">
          {messages.map((m) => (
            <ChatMessage key={m.id} msg={m} onSugestao={send} />
          ))}
          {typing && <TypingIndicator />}
        </div>
      </main>

      <footer className="shrink-0 border-t border-gray-100 bg-white p-4">
        <div className="mx-auto w-full max-w-[800px]">
          <button onClick={reset} className="mb-2 ml-2 text-xs font-medium text-gray-400 hover:text-gray-600">
            Limpar conversa
          </button>
          <ChatInput onSend={send} disabled={typing} />
        </div>
      </footer>
    </div>
  );
}