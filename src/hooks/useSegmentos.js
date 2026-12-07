import { useState, useEffect } from "react";
import { collection, addDoc, deleteDoc, doc, serverTimestamp } from "firebase/firestore";
import { db } from "../services/firebase";
import { useAuth } from "./useAuth";
import { getCachedData } from "../services/cache/cacheService";
import { subscribeCachedSnapshot } from "../services/cache/cacheSync";

export function useSegmentos() {
  const { user } = useAuth();
  const [segmentos, setSegmentos] = useState([]);
  const [cacheUid, setCacheUid] = useState(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState(null);

  useEffect(() => {
    if (!user?.uid) { setSegmentos([]); setCacheUid(null); setCarregando(false); return undefined; }
    let active = true;
    let receivedSnapshot = false;
    getCachedData(user.uid, "segmentos_db").then((record) => {
      if (active && !receivedSnapshot && record) { setSegmentos(record.data); setCacheUid(user.uid); setCarregando(false); }
    }).catch(() => {});
    const unsub = subscribeCachedSnapshot(user.uid, "segmentos_db",
      collection(db, "segmentos_db"),
      (snap) => {
        if (!active) return;
        receivedSnapshot = true;
        const lista = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        lista.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
        setSegmentos(lista);
        setCacheUid(user.uid);
        setCarregando(false);
      },
      (e) => {
        if (!active) return;
        console.error("Erro ao carregar segmentos:", e);
        setErro("Não foi possível carregar os segmentos.");
        setCarregando(false);
      }
    );
    return () => { active = false; unsub(); };
  }, [user?.uid]);

  const segmentosVisiveis = cacheUid === user?.uid ? segmentos : [];

  const criarSegmento = async (nome, unidades = []) => {
    if (!nome || !nome.trim()) throw new Error("Nome inválido");
    const nomeFormatado = nome.trim().replace(/\s+/g, " ");
    
    // Verifica duplicata localmente antes de enviar
    if (segmentosVisiveis.some((s) => s.nome.toLowerCase() === nomeFormatado.toLowerCase())) {
      throw new Error("Este segmento já está cadastrado.");
    }

    await addDoc(collection(db, "segmentos_db"), {
      nome: nomeFormatado,
      unidades: [...new Set(unidades)].filter(Boolean),
      criadoEm: serverTimestamp(),
    });
  };

  const excluirSegmento = async (id) => {
    await deleteDoc(doc(db, "segmentos_db", id));
  };

  return {
    segmentos: segmentosVisiveis,
    carregando,
    erro,
    criarSegmento,
    excluirSegmento,
  };
}
