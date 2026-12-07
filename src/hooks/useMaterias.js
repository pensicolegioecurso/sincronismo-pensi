import { useEffect, useState } from "react";
import { collection } from "firebase/firestore";
import { carregarMaterias, baseMaterias } from "../services/materias";
import { db } from "../services/firebase";
import { useAuth } from "./useAuth";
import { getCachedData } from "../services/cache/cacheService";
import { subscribeCachedQuery } from "../services/cache/cacheSync";

function mapearMaterias(snapshot) {
  const lista = snapshot.docs.filter((item) => item.id !== "__catalog__").map((item) => ({ key: item.id, ...item.data() })).filter((item) => item.ativa !== false);
  const inicializado = snapshot.docs.some((item) => item.id === "__catalog__");
  return lista.length ? lista.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")) : inicializado ? [] : baseMaterias();
}

export function useMaterias({ enabled = true } = {}) {
  const { user } = useAuth();
  const [materias, setMaterias] = useState(baseMaterias);
  const [dataUid, setDataUid] = useState(null);
  const [publicDataLoaded, setPublicDataLoaded] = useState(false);
  const [carregandoMaterias, setCarregandoMaterias] = useState(true);

  useEffect(() => {
    if (!enabled) return undefined;
    let ativo = true;
    if (!user?.uid) { setDataUid(null); setPublicDataLoaded(false); }
    if (user?.uid) {
      let recebeuSnapshot = false;
      const cancelarEntrega = subscribeCachedQuery(user.uid, "materias_db", collection(db, "materias_db"), mapearMaterias, (lista) => {
        recebeuSnapshot = true;
        if (ativo) { setMaterias(lista); setDataUid(user.uid); setCarregandoMaterias(false); }
      }, (error) => { console.error("Erro ao sincronizar matérias:", error); if (ativo) setCarregandoMaterias(false); });
      getCachedData(user.uid, "materias_db").then((record) => {
      if (ativo && !recebeuSnapshot && record) { setMaterias(record.data); setDataUid(user.uid); setCarregandoMaterias(false); }
      }).catch(() => {});
      return () => { ativo = false; cancelarEntrega(); };
    }
    carregarMaterias().then((lista) => {
      if (ativo) { setMaterias(lista); setDataUid(null); setPublicDataLoaded(true); setCarregandoMaterias(false); }
    }).catch((error) => {
      if (ativo) { console.error("Erro ao carregar matérias:", error); setCarregandoMaterias(false); }
    });
    return () => { ativo = false; };
  }, [enabled, user?.uid]);

  const materiasVisiveis = user?.uid ? (dataUid === user.uid ? materias : baseMaterias()) : (dataUid === null && publicDataLoaded ? materias : baseMaterias());
  return { materias: materiasVisiveis, carregandoMaterias };
}
