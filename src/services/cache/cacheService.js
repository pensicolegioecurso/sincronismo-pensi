import { readCache, writeCache, listCache, deleteCacheRecord } from "./cacheDB";
import { CACHE_FORMAT_VERSION } from "./cacheConfig";

const FORMAT_VERSION = CACHE_FORMAT_VERSION;
const inFlight = new Map();
const CACHE_INVALIDATION_EVENT = "sincronismo-cache-invalidated";
const CACHE_CLEARED_EVENT = "sincronismo-cache-cleared";
const CACHE_UPDATED_EVENT = "sincronismo-cache-updated";

function recordKey(uid, collectionKey) {
  return `${uid}:${collectionKey}`;
}

export async function getCachedData(uid, collectionKey) {
  if (!uid) return null;
  try {
    const record = await readCache(recordKey(uid, collectionKey));
    return record?.version === FORMAT_VERSION ? { ...record, data: reviver(record.data) } : null;
  } catch (error) {
    console.warn("Não foi possível ler o cache local:", error);
    return null;
  }
}

export async function saveCachedData(uid, collectionKey, data, metadata = {}) {
  if (!uid) return;
  try {
    await writeCache({
      key: recordKey(uid, collectionKey), uid, collectionKey, data: normalizarParaCache(data),
      syncedAt: new Date().toISOString(), count: Array.isArray(data) ? data.length : (data?.checksDocumentos?.length ?? (Array.isArray(data?.checks) ? data.checks.length + (data.professores?.length || 0) : 1)),
      metadata, version: FORMAT_VERSION,
    });
  } catch (error) {
    console.warn("Não foi possível salvar o cache local:", error);
  }
}

export async function deleteCachedData(uid, collectionKey) {
  if (!uid) return;
  await deleteCacheRecord(recordKey(uid, collectionKey));
}

function normalizarParaCache(value) {
  if (value instanceof Date) return { __cacheType: "date", value: value.toISOString() };
  if (value && typeof value.toDate === "function") return { __cacheType: "date", value: value.toDate().toISOString() };
  if (Array.isArray(value)) return value.map(normalizarParaCache);
  if (value instanceof Set) return { __cacheType: "set", value: [...value].map(normalizarParaCache) };
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, normalizarParaCache(entry)]));
  return value;
}

function reviver(value) {
  if (Array.isArray(value)) return value.map(reviver);
  if (value && typeof value === "object") {
    if (value.__cacheType === "date") return new Date(value.value);
    if (value.__cacheType === "set") return new Set(value.value.map(reviver));
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, reviver(entry)]));
  }
  return value;
}

export async function loadCachedData(uid, collectionKey, fetcher, { refresh = false } = {}) {
  const cached = await getCachedData(uid, collectionKey);
  if (cached && !refresh) return { data: cached.data, cached: true, syncedAt: cached.syncedAt, refresh: null };

  const key = recordKey(uid, collectionKey);
  let request = inFlight.get(key);
  if (!request) {
    request = Promise.resolve().then(fetcher).then(async (data) => {
      await saveCachedData(uid, collectionKey, data);
      return data;
    }).finally(() => inFlight.delete(key));
    inFlight.set(key, request);
  }
  if (cached) return { data: cached.data, cached: true, syncedAt: cached.syncedAt, refresh: request };
  const data = await request;
  return { data, cached: false, syncedAt: new Date().toISOString(), refresh: null };
}

export async function salvarFeedRecente(uid, key, posts) {
  if (!uid || !key.startsWith("feed:principal:")) return;
  const anteriores = (await getCachedData(uid, key))?.data || [];
  const unicos = new Map(anteriores.map((post) => [post.id, post]));
  posts.forEach((post) => unicos.set(post.id, post));
  await saveCachedData(uid, key, [...unicos.values()]);
}

export async function invalidarCachePorPrefixo(prefix, uid = null) {
  try {
    const records = await listCache();
    await Promise.all(records.filter((record) => (!uid || record.uid === uid) && record.collectionKey.startsWith(prefix)).map((record) => deleteCacheRecord(record.key)));
  } catch (error) {
    console.warn("Não foi possível invalidar o cache local:", error);
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(CACHE_INVALIDATION_EVENT, { detail: { prefix, uid } }));
  }
}

export function subscribeCacheInvalidation(callback) {
  if (typeof window === "undefined") return () => {};
  const handler = (event) => callback(event.detail || {});
  window.addEventListener(CACHE_INVALIDATION_EVENT, handler);
  return () => window.removeEventListener(CACHE_INVALIDATION_EVENT, handler);
}

export function emitCacheCleared(uid = null) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(CACHE_CLEARED_EVENT, { detail: { uid } }));
}

export function subscribeCacheCleared(callback) {
  if (typeof window === "undefined") return () => {};
  const handler = (event) => callback(event.detail || {});
  window.addEventListener(CACHE_CLEARED_EVENT, handler);
  return () => window.removeEventListener(CACHE_CLEARED_EVENT, handler);
}

export function emitCacheUpdated(uid, collectionKey, data, metadata = {}) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(CACHE_UPDATED_EVENT, {
    detail: { uid, collectionKey, data, metadata },
  }));
}

export function subscribeCacheUpdated(callback) {
  if (typeof window === "undefined") return () => {};
  const handler = (event) => callback(event.detail || {});
  window.addEventListener(CACHE_UPDATED_EVENT, handler);
  return () => window.removeEventListener(CACHE_UPDATED_EVENT, handler);
}
