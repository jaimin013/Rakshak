'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from './api';

export interface Resource<T> {
  data: T | null;
  error: string | null;
  /** HTTP status when the failure came from the API, so callers can treat 403 as a policy outcome. */
  status: number | null;
  loading: boolean;
  reload: () => void;
}

/**
 * Minimal async resource hook: load, expose loading/error, allow reload.
 *
 * Deliberately small — the app's data needs are request/response, and a caching
 * library would add a dependency and a mental model for no benefit here. Stale
 * responses from superseded requests are discarded.
 */
export function useResource<T>(load: () => Promise<T>, deps: unknown[] = []): Resource<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [nonce, setNonce] = useState(0);

  const requestId = useRef(0);

  // `load` is typically an inline closure; the caller's deps decide when to refetch.
  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => {
    const id = ++requestId.current;
    let active = true;

    setLoading(true);
    setError(null);
    setStatus(null);

    loadRef
      .current()
      .then((result) => {
        if (!active || id !== requestId.current) return;
        setData(result);
      })
      .catch((caught: unknown) => {
        if (!active || id !== requestId.current) return;
        setData(null);
        setError(caught instanceof Error ? caught.message : 'Request failed.');
        setStatus(caught instanceof ApiError ? caught.status : null);
      })
      .finally(() => {
        if (active && id === requestId.current) setLoading(false);
      });

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, nonce]);

  const reload = useCallback(() => setNonce((value) => value + 1), []);

  return { data, error, status, loading, reload };
}
