import { useCallback, useEffect, useState } from "react";
import { collection } from "firebase/firestore";
import { carregarMaterias, baseMaterias } from "../services/materias";
import { db } from "../services/firebase";
import { useAuth } from "./useAuth";
import { subscribeCacheInvalidation } from "../services/cache/cacheService";
import { loadCachedQueryOnce } from "../services/cache/cacheSync";
import { garantirAnoLetivo } from "../services/anoLetivo";
import { obterAnoLetivoAtual, filtrarRegistrosPorAno } from "../utils/anoLetivo";

function mapearMaterias(snapshot, anoLetivo) {
  const lista = filtrarRegistrosPorAno(
    snapshot.docs.filter((item) => item.id !== "__catalog__"),
    anoLetivo,
    (item) => item.data(),
  )
    .map((item) => ({ id: item.id, key: item.data().key || item.id, ...item.data() }))
    .filter((item) => item.ativa !== false);
  const inicializado = snapshot.docs.some((item) => item.id === "__catalog__");
  return lista.length ? lista.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")) : inicializado ? [] : baseMaterias();
}

export function useMaterias({ enabled = true, anoLetivo = obterAnoLetivoAtual() } = {}) {
  const { user } = useAuth();
  const [materias, setMaterias] = useState(baseMaterias);
  const [dataUid, setDataUid] = useState(null);
  const [dataAno, setDataAno] = useState("");
  const [publicDataLoaded, setPublicDataLoaded] = useState(false);
  const [carregandoMaterias, setCarregandoMaterias] = useState(true);
  const [refreshVersion, setRefreshVersion] = useState(0);

  const recarregarMaterias = useCallback(() => setRefreshVersion((value) => value + 1), []);

  useEffect(() => subscribeCacheInvalidation(({ prefix }) => {
    if (prefix === "materias_db:") setRefreshVersion((value) => value + 1);
  }), []);

  useEffect(() => {
    if (!enabled) return undefined;
    let ativo = true;
    setCarregandoMaterias(true);
    if (!user?.uid) { setDataUid(null); setDataAno(""); setPublicDataLoaded(false); }
    if (user?.uid) {
      const cacheKey = `materias_db:${anoLetivo}`;
      loadCachedQueryOnce("public", cacheKey, collection(db, "materias_db"), (snapshot) => mapearMaterias(snapshot, anoLetivo), (lista) => {
        if (ativo) { setMaterias(lista); setDataUid(user.uid); setDataAno(anoLetivo); setCarregandoMaterias(false); }
        if (!lista.length) garantirAnoLetivo("materias_db", anoLetivo, user.uid).catch((error) => {
          console.error("Erro ao preparar matérias do ano letivo:", error);
        });
      }, (error) => { console.error("Erro ao sincronizar matérias:", error); if (ativo) setCarregandoMaterias(false); });
      return () => { ativo = false; };
    }
    const carregarPublicas = async () => {
      try {
        let lista;
        if (import.meta.env.DEV) {
          lista = await carregarMaterias(anoLetivo);
        } else {
          try {
            const response = await fetch(`/api/register-options?tipo=materias&anoLetivo=${encodeURIComponent(anoLetivo)}&anoAtual=${encodeURIComponent(obterAnoLetivoAtual())}`, { cache: "default" });
            const contentType = response.headers.get("content-type") || "";
            if (!contentType.toLowerCase().includes("application/json")) {
              throw new Error("A API pública retornou uma resposta que não é JSON.");
            }
            const dados = await response.json();
            if (!response.ok || !dados?.success) throw new Error(dados?.message || "Falha ao carregar matérias.");
            lista = dados.materias || [];
            if (!lista.length && !dados.materiasCatalogoInicializado) {
              lista = await carregarMaterias(anoLetivo);
            }
          } catch (error) {
            console.warn("Não foi possível usar a API pública de matérias; usando Firestore:", error);
            lista = await carregarMaterias(anoLetivo);
          }
        }
        if (ativo) { setMaterias(lista); setDataUid(null); setDataAno(anoLetivo); setPublicDataLoaded(true); setCarregandoMaterias(false); }
      } catch (error) {
        console.error("Erro ao carregar matérias:", error);
        if (ativo) setCarregandoMaterias(false);
      }
    };
    carregarPublicas();
    return () => { ativo = false; };
  }, [enabled, user?.uid, anoLetivo, refreshVersion]);

  const materiasVisiveis = user?.uid
    ? (dataUid === user.uid && dataAno === anoLetivo ? materias : baseMaterias())
    : (dataUid === null && dataAno === anoLetivo && publicDataLoaded ? materias : baseMaterias());
  return { materias: materiasVisiveis, carregandoMaterias, recarregarMaterias };
}
