import { useState, useEffect } from "react";
import { collection, addDoc, deleteDoc, doc, serverTimestamp } from "firebase/firestore";
import { db } from "../services/firebase";
import { useAuth } from "./useAuth";
import { getCachedData } from "../services/cache/cacheService";
import { subscribeCachedQuery } from "../services/cache/cacheSync";

export function useUnidades() {
  const { user } = useAuth();
  const [unidadesDb, setUnidadesDb] = useState([]);
  const [cacheUid, setCacheUid] = useState(null);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    if (!user?.uid) { setUnidadesDb([]); setCacheUid(null); setCarregando(false); return undefined; }
    let active = true;
    let stopDelivery = () => {};
    const ordenar = (lista) => lista.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    let recebeuSnapshot = false;
    stopDelivery = subscribeCachedQuery(user.uid, "unidades_db", collection(db, "unidades_db"), (snap) => ordenar(snap.docs.map((d) => ({ id: d.id, nome: d.data().nome }))), (next) => {
      recebeuSnapshot = true;
      if (active) { setUnidadesDb(next); setCacheUid(user.uid); setCarregando(false); }
    }, (error) => { console.error("Erro ao sincronizar unidades:", error); if (active) setCarregando(false); });
    getCachedData(user.uid, "unidades_db").then((record) => {
      if (active && !recebeuSnapshot && record) { setUnidadesDb(record.data); setCacheUid(user.uid); setCarregando(false); }
    }).catch((error) => console.warn("Erro ao abrir o cache de unidades:", error));
    return () => { active = false; stopDelivery(); };
  }, [user?.uid]);

  const unidadesVisiveis = cacheUid === user?.uid ? unidadesDb : [];
  const todasUnidades = unidadesVisiveis.map(u => u.nome);

  const criarUnidade = async (nome) => {
    if (!nome) return false;
    if (todasUnidades.includes(nome.trim())) return false; // Já existe
    await addDoc(collection(db, "unidades_db"), {
      nome: nome.trim(),
      criadoEm: serverTimestamp()
    });
    return true;
  };

  const excluirUnidade = async (nome) => {
    const unidadeParaExcluir = unidadesVisiveis.find(u => u.nome === nome);
    if (unidadeParaExcluir) {
      await deleteDoc(doc(db, "unidades_db", unidadeParaExcluir.id));
    }
  };

  return { unidadesDb: unidadesVisiveis, todasUnidades, carregando, criarUnidade, excluirUnidade };
}
