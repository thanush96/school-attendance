'use client';

import { useState, useEffect, useCallback } from 'react';
import { getPendingCount, syncQueue } from '../sync-engine';

export function useSyncStatus() {
  const [pendingCount, setPendingCount] = useState(0);

  const refresh = useCallback(async () => {
    const count = await getPendingCount();
    setPendingCount(count);
  }, []);

  useEffect(() => {
    refresh();
    const interval = setInterval(refresh, 5000);
    return () => clearInterval(interval);
  }, [refresh]);

  const manualSync = useCallback(async () => {
    const result = await syncQueue();
    await refresh();
    return result;
  }, [refresh]);

  return { pendingCount, manualSync, refresh };
}
