import { useEffect, useState } from "react";
import { collection } from "firebase/firestore";
import { carregarMaterias, baseMaterias } from "../services/materias";
import { db } from "../services/firebase";
import { useAuth } from "./useAuth";
import { getCachedData } from "../services/cache/cacheService";
import { subscribeCachedQuery } from "../services/cache/cacheSync";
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

  useEffect(() => {
    if (!enabled) return undefined;
    let ativo = true;
    setCarregandoMaterias(true);
    if (!user?.uid) { setDataUid(null); setDataAno(""); setPublicDataLoaded(false); }
    if (user?.uid) {
      let recebeuSnapshot = false;
      const cacheKey = `materias_db:${anoLetivo}`;
      const cancelarEntrega = subscribeCachedQuery(user.uid, cacheKey, collection(db, "materias_db"), (snapshot) => mapearMaterias(snapshot, anoLetivo), (lista) => {
        recebeuSnapshot = true;
        if (ativo) { setMaterias(lista); setDataUid(user.uid); setDataAno(anoLetivo); setCarregandoMaterias(false); }
      }, (error) => { console.error("Erro ao sincronizar matérias:", error); if (ativo) setCarregandoMaterias(false); });
      getCachedData(user.uid, cacheKey).then((record) => {
      if (ativo && !recebeuSnapshot && record) { setMaterias(record.data); setDataUid(user.uid); setDataAno(anoLetivo); setCarregandoMaterias(false); }
      }).catch(() => {});
      garantirAnoLetivo("materias_db", anoLetivo).catch((error) => {
        console.error("Erro ao preparar matérias do ano letivo:", error);
      });
      return () => { ativo = false; cancelarEntrega(); };
    }
    const carregarPublicas = async () => {
      try {
        const response = await fetch(`/api/register-options?anoLetivo=${encodeURIComponent(anoLetivo)}&anoAtual=${encodeURIComponent(obterAnoLetivoAtual())}`, { cache: "no-store" });
        const dados = await response.json();
        if (!response.ok || !dados?.success) throw new Error(dados?.message || "Falha ao carregar matérias.");
        let lista = dados.materias || [];
        if (!lista.length && !dados.materiasCatalogoInicializado) {
          lista = await carregarMaterias(anoLetivo);
        }
        if (ativo) { setMaterias(lista); setDataUid(null); setDataAno(anoLetivo); setPublicDataLoaded(true); setCarregandoMaterias(false); }
      } catch (error) {
        console.warn("Não foi possível usar a API pública de matérias; usando Firestore:", error);
        try {
          const lista = await carregarMaterias(anoLetivo);
          if (ativo) { setMaterias(lista); setDataUid(null); setDataAno(anoLetivo); setPublicDataLoaded(true); setCarregandoMaterias(false); }
        } catch (fallbackError) {
          if (ativo) { console.error("Erro ao carregar matérias:", fallbackError); setCarregandoMaterias(false); }
        }
      }
    };
    carregarPublicas();
    return () => { ativo = false; };
  }, [enabled, user?.uid, anoLetivo]);

  const materiasVisiveis = user?.uid
    ? (dataUid === user.uid && dataAno === anoLetivo ? materias : baseMaterias())
    : (dataUid === null && dataAno === anoLetivo && publicDataLoaded ? materias : baseMaterias());
  return { materias: materiasVisiveis, carregandoMaterias };
}
