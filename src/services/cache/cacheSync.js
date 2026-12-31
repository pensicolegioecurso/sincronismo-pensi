import { getDocs, onSnapshot } from "firebase/firestore";
import { getCachedData, saveCachedData } from "./cacheService";

const subscriptions = new Map();
const pendingCallbacks = new Map();
const pendingQueries = new Map();

export async function loadCachedQueryOnce(uid, key, queryRef, mapSnapshot, onData, onError, options = {}) {
  let cached = null;
  try {
    cached = await getCachedData(uid, key);
    if (cached) {
      onData(cached.data);
      return cached.data;
    }

    const requestKey = `${uid}:${key}`;
    let request = pendingQueries.get(requestKey);
    if (!request) {
      request = (async () => {
        const snapshot = await getDocs(queryRef);
        const data = mapSnapshot(snapshot);
        await saveCachedData(uid, key, data, options.metadata || {});
        return data;
      })().finally(() => pendingQueries.delete(requestKey));
      pendingQueries.set(requestKey, request);
    }
    const data = await request;
    onData(data);
    return data;
  } catch (error) {
    if (cached) onData(cached.data);
    onError?.(error);
    return null;
  }
}

export function subscribeCachedQuery(uid, key, queryRef, mapSnapshot, onData, onError, options = {}) {
  if (!uid) return () => {};
  const subscriptionKey = `${uid}:${key}`;
  let entry = subscriptions.get(subscriptionKey);
  if (!entry) {
    entry = { callbacks: pendingCallbacks.get(subscriptionKey) || new Set(), unsubscribe: null, lastData: null, keepAlive: options.keepAlive !== false };
    pendingCallbacks.delete(subscriptionKey);
    entry.unsubscribe = onSnapshot(queryRef, (snapshot) => {
      const incoming = mapSnapshot(snapshot);
      const publicar = async () => {
        const cached = options.merge ? await getCachedData(uid, key) : null;
        const data = options.merge ? options.merge(cached?.data, incoming) : incoming;
        const metadata = options.metadata ? options.metadata(data, cached?.metadata) : {};
        await saveCachedData(uid, key, data, metadata);
        entry.lastData = data;
        entry.callbacks.forEach((callback) => callback.next(data));
      };
      publicar().catch((error) => console.warn("Falha ao atualizar cache sincronizado:", error));
    }, (error) => entry.callbacks.forEach((callback) => callback.error?.(error)));
    subscriptions.set(subscriptionKey, entry);
  }
  const callback = { next: onData, error: onError };
  entry.callbacks.add(callback);
  if (entry.lastData) onData(entry.lastData);
  return () => {
    entry.callbacks.delete(callback);
    if (!entry.keepAlive && entry.callbacks.size === 0 && subscriptions.get(subscriptionKey) === entry) {
      entry.unsubscribe?.();
      subscriptions.delete(subscriptionKey);
    }
  };
}

export function subscribeCachedSnapshot(uid, key, queryRef, onSnapshotData, onError) {
  return subscribeCachedQuery(uid, key, queryRef,
    (snapshot) => snapshot.docs.map((documento) => ({ id: documento.id, ...documento.data() })),
    (records) => onSnapshotData({ docs: records.map((record) => ({ id: record.id, data: () => {
      const { id, ...data } = record;
      return data;
    } })) }),
    onError
  );
}

export function stopCachedSubscriptions(uid) {
  for (const [key, entry] of subscriptions) {
    if (!uid || key.startsWith(`${uid}:`)) {
      entry.unsubscribe?.();
      subscriptions.delete(key);
    }
  }
}

export function resetCachedSubscription(uid, key) {
  const subscriptionKey = `${uid}:${key}`;
  const entry = subscriptions.get(subscriptionKey);
  if (!entry) return;
  entry.unsubscribe?.();
  subscriptions.delete(subscriptionKey);
  pendingCallbacks.set(subscriptionKey, entry.callbacks);
}
