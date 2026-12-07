import { useEffect, useState } from "react";
import { loadCachedData } from "../services/cache/cacheService";

export function useCachedData(uid, key, fetcher, enabled = true) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(Boolean(enabled && uid));
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;
    if (!uid || !enabled) { setData(null); setLoading(false); return () => { active = false; }; }
    setLoading(true);
    setError(null);
    loadCachedData(uid, key, fetcher).then(({ data: value, refresh }) => {
      if (!active) return;
      setData(value);
      setLoading(false);
      if (refresh) {
        setSyncing(true);
        refresh.then((updated) => { if (active) setData(updated); })
          .catch((reason) => { if (active) setError(reason); })
          .finally(() => { if (active) setSyncing(false); });
      }
    }).catch((reason) => { if (active) { setError(reason); setLoading(false); } });
    return () => { active = false; };
  }, [uid, key, enabled, fetcher]);

  return { data, loading, syncing, error };
}
