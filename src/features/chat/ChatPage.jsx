import { useRef, useEffect, useState } from "react";
import { ArrowUpRight, Bot } from "lucide-react";
import { ChatMessage } from "./components/ChatMessage";
import { ChatInput } from "./components/ChatInput";
import { TypingIndicator } from "./components/TypingIndicator";
import { useChatEngine } from "./hooks/useChatEngine";
import { useChatContext } from "./hooks/useChatContext";

function ChatLivePage({ onClose }) {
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

function ChatTourDemo({ onTourInteraction }) {
  const [messages, setMessages] = useState([
    { id: "tour-welcome", role: "bot", text: "Olá! Pode me perguntar como encontrar uma função do sistema." },
    {
      id: "tour-suggestions",
      role: "bot",
      text: "Experimente uma sugestão para ver como o assistente pode ajudar.",
      data: { tipo: "sugestoes", itens: ["Abrir o calendário"] },
    },
  ]);

  function responderExemplo(pergunta) {
    setMessages((atuais) => [
      ...atuais.filter((message) => message.id !== "tour-suggestions"),
      { id: `tour-user-${atuais.length}`, role: "user", text: pergunta },
      {
        id: `tour-answer-${atuais.length}`,
        role: "bot",
        text: "Abra o calendário no menu e escolha a unidade e a turma que deseja consultar.",
      },
    ]);
    onTourInteraction?.("chat");
  }

  function reset() {
    setMessages([
      { id: "tour-welcome", role: "bot", text: "Olá! Pode me perguntar como encontrar uma função do sistema." },
      {
        id: "tour-suggestions",
        role: "bot",
        text: "Experimente uma sugestão para ver como o assistente pode ajudar.",
        data: { tipo: "sugestoes", itens: ["Abrir o calendário"] },
      },
    ]);
  }

  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-white" style={{ fontFamily: "inherit" }}>
      <header className="flex items-center justify-between px-6 py-4 shrink-0 border-b border-gray-100">
        <div className="flex items-center gap-2 text-[15px] font-medium text-gray-800">
          <Bot size={21} strokeWidth={1.8} />
          <span>Conversar com o bot</span>
        </div>
      </header>
      <main className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-[800px] flex-col gap-6 px-4 py-8">
          {messages.map((message) => (
            <div key={message.id} data-tour-target={message.id === "tour-suggestions" ? "chat-demo-button" : undefined}>
              <ChatMessage msg={message} onSugestao={responderExemplo} />
            </div>
          ))}
        </div>
      </main>
      <footer className="shrink-0 border-t border-gray-100 bg-white p-4">
        <div className="mx-auto w-full max-w-[800px]">
          <button onClick={reset} className="mb-2 ml-2 text-xs font-medium text-gray-400 hover:text-gray-600">
            Limpar conversa
          </button>
          <ChatInput onSend={responderExemplo} />
        </div>
      </footer>
    </div>
  );
}

export default function ChatPage({ demoMode = false, onTourInteraction, ...props }) {
  if (demoMode) return <ChatTourDemo onTourInteraction={onTourInteraction} />;
  return <ChatLivePage {...props} />;
}