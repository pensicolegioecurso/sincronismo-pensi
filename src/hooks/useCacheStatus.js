import { useCallback, useEffect, useState } from "react";
import { getCacheSummary } from "../services/cache/cacheManager";

export function useCacheStatus(uid) {
  const [status, setStatus] = useState({ count: 0, bytes: 0, lastSync: null });
  const refresh = useCallback(async () => {
    if (!uid) { setStatus({ count: 0, bytes: 0, lastSync: null }); return; }
    setStatus(await getCacheSummary(uid));
  }, [uid]);
  useEffect(() => { refresh().catch(() => {}); }, [refresh]);
  return { ...status, refresh };
}
