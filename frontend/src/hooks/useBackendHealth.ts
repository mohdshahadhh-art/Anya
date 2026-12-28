import { useCallback, useEffect, useRef, useState } from 'react';

import { fetchBackendHealth } from '@/services/healthService';
import type { HealthResponse } from '@/types/api';

export type HealthState = 'checking' | 'online' | 'degraded' | 'offline';

export function useBackendHealth() {
  const [state, setState] = useState<HealthState>('checking');
  const [data, setData] = useState<HealthResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const checkHealth = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setState('checking');
    setError(null);

    try {
      const response = await fetchBackendHealth(controller.signal);
      setData(response);
      setState(response.status === 'ok' ? 'online' : 'degraded');
      setLastCheckedAt(new Date().toISOString());
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      setData(null);
      setState('offline');
      setError('Backend unreachable (start FastAPI on port 8000)');
      setLastCheckedAt(new Date().toISOString());
    }
  }, []);

  useEffect(() => {
    void checkHealth();
    return () => {
      abortRef.current?.abort();
    };
  }, [checkHealth]);

  return { state, data, error, lastCheckedAt, checkHealth };
}
