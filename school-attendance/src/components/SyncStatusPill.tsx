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
      <div className="flex items-center gap-1.5 px-3 py-1 bg-green-100 text-green-800 rounded-full text-xs font-medium">
        <Wifi size={12} />
        Synced
      </div>
    );
  }

  return (
    <div className="flex items-center gap-1.5 px-3 py-1 bg-amber-100 text-amber-800 rounded-full text-xs font-medium">
      {isOnline ? <Wifi size={12} /> : <WifiOff size={12} />}
      <span>
        {isOnline ? '' : 'Offline - '}
        {pendingCount} pending
      </span>
      {isOnline && (
        <button
          onClick={handleSync}
          disabled={syncing}
          className="ml-1 p-0.5 hover:bg-amber-200 rounded"
        >
          <RefreshCw size={12} className={syncing ? 'animate-spin' : ''} />
        </button>
      )}
    </div>
  );
}
