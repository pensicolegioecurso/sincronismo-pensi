import { clearCache, listCache } from "./cacheDB";
import { stopCachedSubscriptions } from "./cacheSync";
import { emitCacheCleared } from "./cacheService";

export async function getCacheSummary(uid) {
  const records = await listCache(uid);
  const json = JSON.stringify(records);
  return {
    count: records.reduce((total, record) => total + (record.count || 0), 0),
    bytes: new Blob([json]).size,
    lastSync: records.map((record) => record.syncedAt).filter(Boolean).sort().at(-1) || null,
  };
}

export async function clearUserCache(uid) {
  if (!uid) throw new Error("UID necessário para limpar o cache da conta.");
  stopCachedSubscriptions(uid);
  const resultado = await clearCache(uid);
  emitCacheCleared(uid);
  return resultado;
}

export async function clearAllCache() {
  stopCachedSubscriptions();
  const resultado = await clearCache();
  emitCacheCleared();
  return resultado;
}
