import { useEffect, useMemo, useState } from "react";
import { carregarChecksDoProfessor, normalizarCheckCache } from "../services/firestoreChecks";
import { getCachedData, saveCachedData } from "../services/cache/cacheService";
import { subscribeCacheCleared, subscribeCacheUpdated } from "../services/cache/cacheService";

const CACHE_CHECKS_PROFESSOR = "checks:professor:historico-completo";

function combinarChecks(cache, recebidos) {
  const cacheDocumentos = cache?.checksDocumentos || cache?.data?.checksDocumentos || [];
  const recebidosDocumentos = recebidos?.checksDocumentos || recebidos?.data?.checksDocumentos || [];
  const porId = new Map(cacheDocumentos.map(normalizarCheckCache).filter(Boolean).map((check) => [check.id, check]));
  recebidosDocumentos.map(normalizarCheckCache).filter(Boolean).forEach((check) => porId.set(check.id, { ...porId.get(check.id), ...check }));
  const checksDocumentos = [...porId.values()];
  return {
    checksDocumentos,
    checksSet: new Set(checksDocumentos.filter((check) => check.tipo !== "justificativa" || check.decisaoJustificativa === "aprovada").map((check) => check.id)),
  };
}

function criarEstadoChecks(checksDocumentos) {
  return {
    checksDocumentos,
    checksSet: new Set(checksDocumentos.filter((check) => check.tipo !== "justificativa" || check.decisaoJustificativa === "aprovada").map((check) => check.id)),
  };
}

function dentroDoPeriodo(check, periodo) {
  if (!periodo) return true;
  const data = String(check.dataReal || "").slice(0, 10);
  if (typeof periodo === "object" && periodo.inicio && periodo.fim) return data >= periodo.inicio && data <= periodo.fim;
  const valor = String(periodo);
  if (/^\d{4}-\d{2}-\d{2}$/.test(valor)) return data === valor;
  return data >= `${valor}-01-01` && data <= `${valor}-12-31`;
}

export function useChecksDoProfessor(uid, periodo = null, enabled = true) {
  const [todosChecks, setTodosChecks] = useState({ checksSet: new Set(), checksDocumentos: [] });
  const [checksOverrides, setChecksOverrides] = useState({});
  const [cacheUid, setCacheUid] = useState(uid);
  const [carregando, setCarregando] = useState(Boolean(uid && enabled));
  const [cacheRevision, setCacheRevision] = useState(0);
  const chavePeriodo = typeof periodo === "object" ? JSON.stringify(periodo) : String(periodo ?? "todos");

  useEffect(() => subscribeCacheCleared(({ uid: uidLimpo }) => {
    if (!uidLimpo || uidLimpo === uid) setCacheRevision((valor) => valor + 1);
  }), [uid]);

  useEffect(() => subscribeCacheUpdated(({ uid: uidAtualizado, collectionKey, data }) => {
    if (uidAtualizado !== uid || collectionKey !== CACHE_CHECKS_PROFESSOR || !data) return;
    setTodosChecks(criarEstadoChecks((data.checksDocumentos || []).map(normalizarCheckCache).filter(Boolean)));
    setCarregando(false);
  }), [uid]);

  useEffect(() => {
    if (!uid || !enabled) {
      if (!uid) {
        setTodosChecks({ checksSet: new Set(), checksDocumentos: [] });
        setCacheUid(null);
      }
      setCarregando(false);
      return undefined;
    }

    let ativo = true;
    setCacheUid(uid);
    setCarregando(true);
    async function carregarChecks() {
      const record = await getCachedData(uid, CACHE_CHECKS_PROFESSOR);
      if (!ativo) return;
      if (record) {
        setTodosChecks(criarEstadoChecks((record.data?.checksDocumentos || []).map(normalizarCheckCache).filter(Boolean)));
        setCarregando(false);
        const latestUpdatedAt = record.metadata?.latestUpdatedAt;
        const recebidos = await carregarChecksDoProfessor(uid, latestUpdatedAt);
        const dados = combinarChecks(record.data, recebidos);
        const metadata = {
          ...(record.metadata || {}),
          latestUpdatedAt: recebidos.latestUpdatedAt || latestUpdatedAt || new Date().toISOString(),
        };
        await saveCachedData(uid, CACHE_CHECKS_PROFESSOR, dados, metadata);
        if (ativo) setTodosChecks(dados);
        return;
      }

      const recebidos = await carregarChecksDoProfessor(uid);
      const cacheDuranteLeitura = await getCachedData(uid, CACHE_CHECKS_PROFESSOR);
      const dados = combinarChecks(cacheDuranteLeitura?.data, recebidos);
      await saveCachedData(uid, CACHE_CHECKS_PROFESSOR, dados, {
        ...(cacheDuranteLeitura?.metadata || {}),
        latestUpdatedAt: recebidos.latestUpdatedAt || new Date().toISOString(),
      });
      if (ativo) {
        setTodosChecks(dados);
        setCarregando(false);
      }
    }

    carregarChecks().catch((error) => {
      console.error("Não foi possível ler o cache de Checks:", error);
      if (ativo) setCarregando(false);
    });

    return () => { ativo = false; };
  }, [uid, enabled, cacheRevision]);

  const filtrados = useMemo(() => {
    const checksDocumentos = todosChecks.checksDocumentos.filter((check) => dentroDoPeriodo(check, periodo));
    const checksSet = new Set(checksDocumentos.filter((check) => check.tipo !== "justificativa" || check.decisaoJustificativa === "aprovada").map((check) => check.id));
    Object.entries(checksOverrides).forEach(([id, override]) => {
      if (override.periodo !== chavePeriodo) return;
      override.checked ? checksSet.add(id) : checksSet.delete(id);
    });
    return { checksSet, checksDocumentos };
  }, [todosChecks, chavePeriodo, checksOverrides]);

  const sincronizarCheckLocal = (check) => {
    setTodosChecks((atuais) => {
      const porId = new Map(atuais.checksDocumentos.map((item) => [item.id, item]));
      porId.set(check.id, { ...porId.get(check.id), ...check });
      return criarEstadoChecks([...porId.values()]);
    });
    setChecksOverrides({});
  };

  const removerCheckLocal = (id) => {
    setTodosChecks((atuais) => criarEstadoChecks(atuais.checksDocumentos.filter((check) => check.id !== id)));
    setChecksOverrides({});
  };

  const uidAtual = cacheUid === uid;
  return {
    checksSet: uidAtual ? filtrados.checksSet : new Set(),
    setChecksSet: (atualizar) => setChecksOverrides((anteriores) => {
      const base = new Set(filtrados.checksSet);
      const novo = typeof atualizar === "function" ? atualizar(base) : atualizar;
      const alteracoes = { ...anteriores };
      base.forEach((id) => { if (!novo.has(id)) alteracoes[id] = { checked: false, periodo: chavePeriodo }; });
      novo.forEach((id) => { if (!base.has(id)) alteracoes[id] = { checked: true, periodo: chavePeriodo }; });
      return alteracoes;
    }),
    checksDocumentos: uidAtual ? filtrados.checksDocumentos : [],
    carregandoChecks: carregando,
    sincronizarCheckLocal,
    removerCheckLocal,
  };
}
