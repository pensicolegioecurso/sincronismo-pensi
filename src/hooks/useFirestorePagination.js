import { useCallback, useEffect, useRef, useState } from "react";
import { collection, documentId, getDocs, limit, orderBy, query, startAfter } from "firebase/firestore";
import { db } from "../services/firebase";
import { deleteCachedData, getCachedData, saveCachedData, subscribeCacheInvalidation } from "../services/cache/cacheService";

const TAMANHO_PAGINA = 10;
const SEM_RESTRICOES = [];

export function useFirestorePagination({ uid, enabled, collectionName, cachePrefix, cacheKey, constraints = SEM_RESTRICOES }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [hasMore, setHasMore] = useState(false);
  const cursorRef = useRef(null);
  const loadingRequestRef = useRef(null);
  const requestIdRef = useRef(0);

  const carregarPagina = useCallback(async (reiniciar = false) => {
    if (!enabled || !uid) return;
    const requestId = requestIdRef.current;
    if (loadingRequestRef.current === requestId) return;
    const cursor = reiniciar ? null : cursorRef.current;
    loadingRequestRef.current = requestId;
    setError("");
    setLoading(true);
    try {
      const cachePageKey = `${cachePrefix}${cacheKey}:page:${cursor || "inicio"}`;
      const cached = await getCachedData(uid, cachePageKey);
      if (cached) {
        if (requestId !== requestIdRef.current) return;
        const page = cached.data || [];
        setItems((current) => reiniciar ? page : [...current, ...page]);
        cursorRef.current = cached.metadata?.lastDocumentId || null;
        setHasMore(cached.metadata?.hasMore === true);
        return;
      }

      const queryParts = [
        collection(db, collectionName),
        ...constraints,
        orderBy(documentId()),
        ...(cursor ? [startAfter(cursor)] : []),
        limit(TAMANHO_PAGINA),
      ];
      const snapshot = await getDocs(query(...queryParts));
      const page = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
      const metadata = {
        lastDocumentId: snapshot.docs[snapshot.docs.length - 1]?.id || cursor || null,
        hasMore: snapshot.size === TAMANHO_PAGINA,
      };
      await saveCachedData(uid, cachePageKey, page, metadata);
      if (requestId !== requestIdRef.current) return;
      setItems((current) => reiniciar ? page : [...current, ...page]);
      cursorRef.current = metadata.lastDocumentId;
      setHasMore(metadata.hasMore);
    } catch (error) {
      console.error(`Erro ao carregar a página de ${collectionName}:`, error);
      if (requestId === requestIdRef.current) setError("Não foi possível carregar esta lista. Tente novamente.");
    } finally {
      if (loadingRequestRef.current === requestId) loadingRequestRef.current = null;
      if (requestId === requestIdRef.current) setLoading(false);
    }
  }, [cacheKey, cachePrefix, collectionName, constraints, enabled, uid]);

  const reload = useCallback(() => {
    requestIdRef.current += 1;
    cursorRef.current = null;
    setItems([]);
    setHasMore(false);
    void (async () => {
      try {
        await deleteCachedData(uid, `${cachePrefix}${cacheKey}:page:inicio`);
      } catch (error) {
        console.error(`Erro ao limpar o cache da página de ${collectionName}:`, error);
        setError("Não foi possível atualizar o cache desta lista.");
        return;
      }
      await carregarPagina(true);
    })();
  }, [cacheKey, cachePrefix, carregarPagina, collectionName, uid]);

  useEffect(() => {
    if (!enabled || !uid) {
      requestIdRef.current += 1;
      cursorRef.current = null;
      setItems([]);
      setHasMore(false);
      setError("");
      setLoading(false);
      return undefined;
    }
    requestIdRef.current += 1;
    cursorRef.current = null;
    setItems([]);
    setHasMore(false);
    setError("");
    void carregarPagina(true);
    return subscribeCacheInvalidation(({ prefix }) => {
      const basePrefix = cachePrefix.endsWith(":") ? cachePrefix.slice(0, -1) : cachePrefix;
      if (prefix === basePrefix || prefix.startsWith(cachePrefix)) reload();
    });
  }, [cachePrefix, cacheKey, carregarPagina, enabled, reload, uid]);

  return {
    items,
    loading,
    error,
    hasMore,
    loadMore: () => { if (hasMore && !loading) void carregarPagina(false); },
    reload,
  };
}
