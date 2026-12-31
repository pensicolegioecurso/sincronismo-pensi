import { useEffect, useState } from "react";
import { collection } from "firebase/firestore";
import { db } from "../services/firebase";
import { loadCachedQueryOnce } from "../services/cache/cacheSync";
import { subscribeCacheCleared, subscribeCacheInvalidation } from "../services/cache/cacheService";

function obterAnoDaData(valor) {
  if (typeof valor === "string") return valor.match(/^(\d{4})/)?.[1] || "";
  if (valor instanceof Date && !Number.isNaN(valor.getTime())) return String(valor.getFullYear());
  if (typeof valor?.toDate === "function") {
    const data = valor.toDate();
    return Number.isNaN(data.getTime()) ? "" : String(data.getFullYear());
  }
  return "";
}

function mapearAnos(calendarios) {
  return [...new Set(calendarios
    .map((calendario) => obterAnoDaData(calendario.inicio))
    .filter((ano) => Number.isInteger(Number(ano)) && Number(ano) >= 2000 && Number(ano) <= 2100))]
    .sort((a, b) => Number(a) - Number(b));
}

export function useAnosLetivos() {
  const [anosLetivos, setAnosLetivos] = useState([]);
  const [carregandoAnos, setCarregandoAnos] = useState(true);
  const [erroAnos, setErroAnos] = useState("");
  const [refreshVersion, setRefreshVersion] = useState(0);

  useEffect(() => {
    const pararInvalidacao = subscribeCacheInvalidation(({ prefix }) => {
      if (prefix === "calendarios") setRefreshVersion((valor) => valor + 1);
    });
    const pararLimpeza = subscribeCacheCleared(({ uid }) => {
      if (!uid || uid === "public") setRefreshVersion((valor) => valor + 1);
    });
    return () => {
      pararInvalidacao();
      pararLimpeza();
    };
  }, []);

  useEffect(() => {
    let ativo = true;
    setCarregandoAnos(true);
    setErroAnos("");
    loadCachedQueryOnce(
      "public",
      "calendarios",
      collection(db, "calendarios"),
      (snapshot) => snapshot.docs.map((item) => item.data()),
      (calendarios) => {
        if (!ativo) return;
        setAnosLetivos(mapearAnos(calendarios));
        setCarregandoAnos(false);
      },
      (error) => {
        console.error("Erro ao carregar anos letivos dos calendários:", error);
        if (ativo) {
          setErroAnos("Não foi possível carregar os anos dos calendários.");
          setCarregandoAnos(false);
        }
      }
    );
    return () => {
      ativo = false;
    };
  }, [refreshVersion]);

  return { anosLetivos, carregandoAnos, erroAnos };
}
