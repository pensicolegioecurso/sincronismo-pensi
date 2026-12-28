import { useState, useEffect } from "react";
import { collection, addDoc, deleteDoc, doc, serverTimestamp } from "firebase/firestore";
import { db } from "../services/firebase";
import { useAuth } from "./useAuth";
import { getCachedData } from "../services/cache/cacheService";
import { subscribeCachedQuery } from "../services/cache/cacheSync";
import { garantirAnoLetivo } from "../services/anoLetivo";
import { obterAnoLetivoAtual, filtrarRegistrosPorAno } from "../utils/anoLetivo";

export function useUnidades({ anoLetivo = obterAnoLetivoAtual() } = {}) {
  const { user } = useAuth();
  const [unidadesDb, setUnidadesDb] = useState([]);
  const [cacheUid, setCacheUid] = useState(null);
  const [cacheAno, setCacheAno] = useState("");
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    if (!user?.uid) { setUnidadesDb([]); setCacheUid(null); setCacheAno(""); setCarregando(false); return undefined; }
    let active = true;
    let stopDelivery = () => {};
    setCarregando(true);
    const ordenar = (lista) => lista.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    let recebeuSnapshot = false;
    const cacheKey = `unidades_db:${anoLetivo}`;
    stopDelivery = subscribeCachedQuery(user.uid, cacheKey, collection(db, "unidades_db"), (snap) => ordenar(filtrarRegistrosPorAno(snap.docs, anoLetivo, (d) => d.data())
      .map((d) => ({ id: d.id, nome: d.data().nome, anoLetivo: d.data().anoLetivo }))), (next) => {
      recebeuSnapshot = true;
      if (active) { setUnidadesDb(next); setCacheUid(user.uid); setCacheAno(anoLetivo); setCarregando(false); }
    }, (error) => { console.error("Erro ao sincronizar unidades:", error); if (active) setCarregando(false); });
    getCachedData(user.uid, cacheKey).then((record) => {
      if (active && !recebeuSnapshot && record) { setUnidadesDb(record.data); setCacheUid(user.uid); setCacheAno(anoLetivo); setCarregando(false); }
    }).catch((error) => console.warn("Erro ao abrir o cache de unidades:", error));
    garantirAnoLetivo("unidades_db", anoLetivo).catch((error) => {
      console.error("Erro ao preparar unidades do ano letivo:", error);
    });
    return () => { active = false; stopDelivery(); };
  }, [user?.uid, anoLetivo]);

  const unidadesVisiveis = cacheUid === user?.uid && cacheAno === anoLetivo ? unidadesDb : [];
  const todasUnidades = unidadesVisiveis.map(u => u.nome);

  const criarUnidade = async (nome) => {
    if (!nome) return false;
    if (todasUnidades.includes(nome.trim())) return false; // Já existe
    await addDoc(collection(db, "unidades_db"), {
      nome: nome.trim(),
      anoLetivo,
      criadoEm: serverTimestamp()
    });
    return true;
  };

  const excluirUnidade = async (nome) => {
    await garantirAnoLetivo("unidades_db", anoLetivo);
    const unidadeParaExcluir = unidadesVisiveis.find(u => u.nome === nome && u.anoLetivo === anoLetivo);
    if (unidadeParaExcluir) {
      await deleteDoc(doc(db, "unidades_db", unidadeParaExcluir.id));
    }
  };

  return { unidadesDb: unidadesVisiveis, todasUnidades, carregando, criarUnidade, excluirUnidade };
}
