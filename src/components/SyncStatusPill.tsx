'use client';

import { useOnlineStatus } from '@/lib/hooks/use-online-status';
import { useSyncStatus } from '@/lib/hooks/use-sync-status';
import { RefreshCw, Wifi, WifiOff } from 'lucide-react';
import { useState } from 'react';

export function SyncStatusPill() {
  const isOnline = useOnlineStatus();
  const { pendingCount, manualSync } = useSyncStatus();
  const [syncing, setSyncing] = useState(false);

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
      <div className="flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium bg-green-100 text-green-800">
        <Wifi size={12} />
        Synced
      </div>
    );
  }

  return (
    <div className="flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium bg-amber-100 text-amber-800">
      {isOnline ? <Wifi size={12} /> : <WifiOff size={12} />}
      <span>
        {isOnline ? '' : 'Offline - '}
        {pendingCount} pending
      </span>
      {isOnline && (
        <button
          onClick={handleSync}
          disabled={syncing}
          className="ml-1 rounded p-0.5 hover:bg-amber-200"
        >
          <RefreshCw size={12} className={syncing ? 'animate-spin' : ''} />
        </button>
      )}
    </div>
  );
}
