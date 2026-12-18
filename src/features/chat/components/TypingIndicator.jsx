import { Bot } from "lucide-react";

export function TypingIndicator() {
  return (
    <div className="chat-msg chat-msg-bot">
      <Bot className="chat-msg-avatar" size={22} strokeWidth={1.8} />
      <div className="chat-msg-bubble chat-typing">
        <span />
        <span />
        <span />
      </div>
    </div>
  );
}