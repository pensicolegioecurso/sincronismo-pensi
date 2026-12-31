import { useState, useEffect } from "react";
import { collection, addDoc, deleteDoc, doc, serverTimestamp } from "firebase/firestore";
import { db } from "../services/firebase";
import { useAuth } from "./useAuth";
import { invalidarCachePorPrefixo, subscribeCacheInvalidation } from "../services/cache/cacheService";
import { loadCachedQueryOnce } from "../services/cache/cacheSync";
import { garantirAnoLetivo } from "../services/anoLetivo";
import { obterAnoLetivoAtual, filtrarRegistrosPorAno } from "../utils/anoLetivo";

export function useUnidades({ enabled = true, anoLetivo = obterAnoLetivoAtual() } = {}) {
  const { user } = useAuth();
  const [unidadesDb, setUnidadesDb] = useState([]);
  const [cacheUid, setCacheUid] = useState(null);
  const [cacheAno, setCacheAno] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [refreshVersion, setRefreshVersion] = useState(0);

  useEffect(() => subscribeCacheInvalidation(({ prefix }) => {
    if (prefix === "unidades_db:") setRefreshVersion((value) => value + 1);
  }), []);

  useEffect(() => {
    if (!enabled) return undefined;
    if (!user?.uid) { setUnidadesDb([]); setCacheUid(null); setCacheAno(""); setCarregando(false); return undefined; }
    let active = true;
    setCarregando(true);
    const ordenar = (lista) => lista.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    const cacheKey = `unidades_db:${anoLetivo}`;
    loadCachedQueryOnce("public", cacheKey, collection(db, "unidades_db"), (snap) => ordenar(filtrarRegistrosPorAno(snap.docs, anoLetivo, (d) => d.data())
      .map((d) => ({ id: d.id, nome: d.data().nome, anoLetivo: d.data().anoLetivo }))), (next) => {
      if (active) { setUnidadesDb(next); setCacheUid(user.uid); setCacheAno(anoLetivo); setCarregando(false); }
      if (!next.length) garantirAnoLetivo("unidades_db", anoLetivo, user.uid).catch((error) => {
        console.error("Erro ao preparar unidades do ano letivo:", error);
      });
    }, (error) => { console.error("Erro ao sincronizar unidades:", error); if (active) setCarregando(false); });
    return () => { active = false; };
  }, [enabled, user?.uid, anoLetivo, refreshVersion]);

  const unidadesVisiveis = cacheUid === user?.uid && cacheAno === anoLetivo ? unidadesDb : [];
  const todasUnidades = unidadesVisiveis.map(u => u.nome);

  const criarUnidade = async (nome) => {
    if (!nome) return false;
    if (todasUnidades.includes(nome.trim())) return false; // Já existe
    const referencia = await addDoc(collection(db, "unidades_db"), {
      nome: nome.trim(),
      anoLetivo,
      criadoEm: serverTimestamp()
    });
    setUnidadesDb((atuais) => [...atuais, { id: referencia.id, nome: nome.trim(), anoLetivo }].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")));
    await invalidarCachePorPrefixo("unidades_db:", "public");
    return true;
  };

  const excluirUnidade = async (nome) => {
    await garantirAnoLetivo("unidades_db", anoLetivo, user?.uid);
    const unidadeParaExcluir = unidadesVisiveis.find(u => u.nome === nome && u.anoLetivo === anoLetivo);
    if (unidadeParaExcluir) {
      await deleteDoc(doc(db, "unidades_db", unidadeParaExcluir.id));
      setUnidadesDb((atuais) => atuais.filter((item) => item.id !== unidadeParaExcluir.id));
      await invalidarCachePorPrefixo("unidades_db:", "public");
    }
  };

  return { unidadesDb: unidadesVisiveis, todasUnidades, carregando, criarUnidade, excluirUnidade };
}
