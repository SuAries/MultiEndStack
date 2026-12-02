import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { admin } from '@/store/session';
import { reportError } from '@/utils/feedback';
export function useAdmin() {
  return useSyncExternalStore(admin.subscribe, admin.getSnapshot);
}
export function useResource<T>(loader: () => Promise<T>) {
  const reference = useRef(loader);
  reference.current = loader;
  const generation = useRef(0);
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const reload = useCallback(async () => {
    const current = ++generation.current;
    setLoading(true);
    setError('');
    try {
      const value = await reference.current();
      if (current === generation.current) setData(value);
    } catch (cause) {
      if (current === generation.current) setError(reportError(cause, '加载失败'));
    } finally {
      if (current === generation.current) setLoading(false);
    }
  }, []);
  useEffect(() => {
    void reload();
    return () => {
      generation.current++;
    };
  }, [reload]);
  return { data, loading, error, reload };
}
