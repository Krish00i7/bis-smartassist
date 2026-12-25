import { useCallback, useEffect, useState } from 'react';
import { fetchPublishedStandards, type StandardRecord } from '../lib/standardsCatalogue';

export interface PublishedStandardsState {
  standards: StandardRecord[];
  loading: boolean;
  error: string | null;
  reload: () => void;
}

/** Loads the published standards catalogue with loading, empty and error state support. */
export function usePublishedStandards(): PublishedStandardsState {
  const [standards, setStandards] = useState<StandardRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  const reload = useCallback(() => setTick((value) => value + 1), []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    void (async () => {
      const result = await fetchPublishedStandards();
      if (cancelled) return;
      if (result.ok) {
        setStandards(result.data);
        setError(null);
      } else {
        setStandards([]);
        setError(result.error);
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [tick]);

  return { standards, loading, error, reload };
}
