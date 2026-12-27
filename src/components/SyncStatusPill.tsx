'use client';

import { useOnlineStatus } from '@/lib/hooks/use-online-status';
import { useSyncStatus } from '@/lib/hooks/use-sync-status';
import { RefreshCw, Wifi, WifiOff } from 'lucide-react';
import { useState } from 'react';

export function SyncStatusPill({ variant = 'light' }: { variant?: 'light' | 'dark' }) {
  const isOnline = useOnlineStatus();
  const { pendingCount, manualSync } = useSyncStatus();
  const [syncing, setSyncing] = useState(false);
  const isDark = variant === 'dark';

  const handleSync = async () => {
    setSyncing(true);
    try {
      await manualSync();
    } finally {
      setSyncing(false);
    }
  };

  if (isOnline && pendingCount === 0) {
    return (
      <div className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${isDark ? 'bg-emerald-400/10 text-emerald-300' : 'bg-green-100 text-green-800'}`}>
        <Wifi size={12} />
        Synced
      </div>
    );
  }

  return (
    <div className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${isDark ? 'bg-amber-400/10 text-amber-300' : 'bg-amber-100 text-amber-800'}`}>
      {isOnline ? <Wifi size={12} /> : <WifiOff size={12} />}
      <span>
        {isOnline ? '' : 'Offline - '}
        {pendingCount} pending
      </span>
      {isOnline && (
        <button
          onClick={handleSync}
          disabled={syncing}
          className={`ml-1 rounded p-0.5 ${isDark ? 'hover:bg-amber-400/20' : 'hover:bg-amber-200'}`}
        >
          <RefreshCw size={12} className={syncing ? 'animate-spin' : ''} />
        </button>
      )}
    </div>
  );
}
