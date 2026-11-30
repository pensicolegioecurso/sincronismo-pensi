
import { X, Mail, MapPin, UserRound, MessageCircle, Star } from "lucide-react";

export default function ProfileHeader({ user, onClose, onDirectMessage, onAddShortcut }) {
  return (
    <header className="border-b border-gray-100 bg-white px-5 py-4">
      <div className="flex items-center">
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar perfil"
          className="ml-auto flex h-9 w-9 items-center justify-center rounded-lg text-gray-500 transition hover:bg-gray-100 hover:text-gray-950"
        >
          <X size={17} />
        </button>
      </div>

      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gray-100 text-gray-700">
          <UserRound size={21} />
        </div>

        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-semibold leading-tight tracking-tight text-gray-950">
            {user?.nome || "Professor"}
          </h2>

          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="flex min-w-0 items-center gap-1 text-[10px] font-semibold text-gray-500">
              <Mail size={11} />
              <span className="truncate">{user?.email}</span>
            </span>

            <span className="flex items-center gap-1 text-[10px] font-semibold text-gray-500">
              <MapPin size={11} />
              <span className="truncate">{user?.unidade || "Sem unidade"}</span>
            </span>
          </div>
        </div>
        {onDirectMessage && (
          <button type="button" onClick={() => onDirectMessage(user)} className="flex shrink-0 items-center gap-2 rounded-lg bg-pensi-yellow px-3 py-2 text-xs font-semibold text-gray-950 transition hover:brightness-95">
            <MessageCircle size={15} /> Direct
          </button>
        )}
        {onAddShortcut && (
          <button type="button" onClick={() => onAddShortcut(user)} className="flex shrink-0 items-center gap-2 rounded-full border border-gray-200 px-3 py-2 text-xs font-bold text-gray-700 hover:bg-amber-50">
            <Star size={15} /> Atalho
          </button>
        )}
      </div>
    </header>
  );
}
