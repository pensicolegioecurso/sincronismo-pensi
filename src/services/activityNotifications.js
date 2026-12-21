import { collection, doc, serverTimestamp } from "firebase/firestore";
import { db } from "./firebase";

export function criarNotificacao(uid, dados) {
  if (!uid) return null;

  return {
    ref: doc(collection(db, "users", uid, "notifications")),
    data: {
      type: dados.type,
      title: String(dados.title || "Nova atividade").slice(0, 120),
      message: String(dados.message || "").slice(0, 500),
      actorUid: dados.actorUid,
      actorName: String(dados.actorName || "Usuário").slice(0, 100),
      checkId: dados.checkId || null,
      sourceId: String(dados.sourceId || ""),
      ...(dados.sourceItemId ? { sourceItemId: String(dados.sourceItemId) } : {}),
      createdAt: serverTimestamp(),
      readAt: null,
    },
  };
}
