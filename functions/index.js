import { initializeApp } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";

initializeApp();

const db = getFirestore();

function umMesAntes(data) {
  const limite = new Date(data);
  const diaOriginal = limite.getDate();
  limite.setDate(1);
  limite.setMonth(limite.getMonth() - 1);
  const ultimoDiaDoMes = new Date(limite.getFullYear(), limite.getMonth() + 1, 0).getDate();
  limite.setDate(Math.min(diaOriginal, ultimoDiaDoMes));
  return limite;
}

export const removerConversasInativas = onSchedule(
  { schedule: "every day 03:00", timeZone: "America/Sao_Paulo" },
  async () => {
    const limite = Timestamp.fromDate(umMesAntes(new Date()));
    const antigas = await db.collection("direct_chats").where("updatedAt", "<", limite).get();

    for (const conversa of antigas.docs) {
      await db.recursiveDelete(conversa.ref);
    }
  }
);
