'use client';

import { useEffect, useState } from 'react';
import { db, type SyncQueueItem } from '@/lib/db';
import { useProfile } from '@/lib/hooks/use-profile';
import { SyncStatusPill } from '@/components/SyncStatusPill';
import { createClient } from '@/lib/supabase-client';
import { formatTime, formatDate } from '@/lib/utils';
import { Check, Clock, Upload, AlertCircle } from 'lucide-react';

interface HistoryItem {
  id: string;
  room_code: string;
  subject: string;
  period_type: string;
  check_in_at: string;
  check_out_at: string | null;
  duration_mins: number | null;
  lesson_note: string | null;
  status: string;
  synced: boolean;
  display_name?: string;
}

export default function HistoryPage() {
  const { profile } = useProfile();
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [pageLimit, setPageLimit] = useState(20);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    async function load() {
      const history: HistoryItem[] = [];

      // Get local unsynced items (filtered by current teacher)
      const allLocalItems = await db.syncQueue.toArray();
      const localItems = profile ? allLocalItems.filter(i => i.teacher_id === profile.id) : [];
      const classrooms = await db.classrooms.toArray();
      const getDisplayName = (code: string) => classrooms.find(c => c.room_code === code)?.display_name || code;

      for (const item of localItems) {
        history.push({
          id: item.id,
          room_code: item.room_code,
          subject: item.subject,
          period_type: item.period_type,
          check_in_at: item.check_in_at,
          check_out_at: item.check_out_at || null,
          duration_mins: item.duration_mins || null,
          lesson_note: item.lesson_note || null,
          status: item.status,
          synced: item.synced === 1,
          display_name: getDisplayName(item.room_code),
        });
      }

      // Get remote items
      if (navigator.onLine && profile) {
        try {
          const supabase = createClient();
          const { data } = await supabase
            .from('attendance_logs')
            .select('*, classrooms(display_name)')
            .eq('teacher_id', profile.id)
            .order('check_in_at', { ascending: false })
            .limit(pageLimit + 1);

          if (data) {
            for (const log of data) {
              if (!history.find(h => h.id === log.id)) {
                history.push({
                  id: log.id,
                  room_code: log.room_code,
                  subject: log.subject,
                  period_type: log.period_type,
                  check_in_at: log.check_in_at,
                  check_out_at: log.check_out_at,
                  duration_mins: log.duration_mins,
                  lesson_note: log.lesson_note,
                  status: log.status,
                  synced: true,
                  display_name: (log.classrooms as Record<string, string>)?.display_name || log.room_code,
                });
              }
            }
          }
        } catch {
          // Offline - show local only
        }
      }

      history.sort((a, b) => new Date(b.check_in_at).getTime() - new Date(a.check_in_at).getTime());
      setHasMore(history.length > pageLimit);
      setItems(history.slice(0, pageLimit));
      setLoading(false);
    }
    load();
  }, [profile, pageLimit]);

  const handleLoadMore = () => {
    setLoadingMore(true);
    setPageLimit(prev => prev + 20);
  };

  useEffect(() => { if (loadingMore) setLoadingMore(false); }, [items]);

  const todayStr = new Date().toISOString().split('T')[0];
  const todayItems = items.filter(i => i.check_in_at.startsWith(todayStr));
  const olderItems = items.filter(i => !i.check_in_at.startsWith(todayStr));

  return (
    <div>
      <header className="bg-white border-b border-slate-200 px-4 py-3 flex items-center justify-between">
        <h1 className="font-bold text-lg text-slate-900">History</h1>
        <SyncStatusPill />
      </header>

      <main className="p-4 max-w-lg mx-auto">
        {loading ? (
          <div className="text-center py-12 text-slate-400">Loading...</div>
        ) : items.length === 0 ? (
          <div className="text-center py-12 text-slate-400">
            <Clock size={32} className="mx-auto mb-2 text-slate-300" />
            <p className="text-sm">No attendance records yet</p>
          </div>
        ) : (
          <>
            {todayItems.length > 0 && (
              <div className="mb-6">
                <h2 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Today</h2>
                <div className="space-y-2">
                  {todayItems.map(item => <HistoryCard key={item.id} item={item} />)}
                </div>
              </div>
            )}
            {olderItems.length > 0 && (
              <div>
                <h2 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Earlier</h2>
                <div className="space-y-2">
                  {olderItems.map(item => <HistoryCard key={item.id} item={item} />)}
                </div>
              </div>
            )}
            {hasMore && (
              <button
                onClick={handleLoadMore}
                disabled={loadingMore}
                className="w-full py-3 mt-4 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-600 active:bg-slate-50 disabled:opacity-50"
              >
                {loadingMore ? 'Loading...' : 'Load More'}
              </button>
            )}
          </>
        )}
      </main>
    </div>
  );
}

function HistoryCard({ item }: { item: HistoryItem }) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-3">
      <div className="flex items-start justify-between">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <p className="font-semibold text-sm text-slate-900">{item.display_name || item.room_code}</p>
            {item.status === 'active' && (
              <span className="text-[10px] bg-green-100 text-green-700 px-1.5 py-0.5 rounded-full font-medium">Active</span>
            )}
          </div>
          <div className="flex items-center gap-1.5 mt-1 flex-wrap">
            <span className="text-xs bg-blue-50 text-blue-700 px-1.5 py-0.5 rounded">{item.subject}</span>
            <span className={`text-xs px-1.5 py-0.5 rounded ${
              item.period_type === 'relief' ? 'bg-amber-50 text-amber-700' :
              item.period_type === 'double_period' ? 'bg-purple-50 text-purple-700' :
              'bg-slate-50 text-slate-600'
            }`}>
              {item.period_type === 'double_period' ? 'Double' : item.period_type === 'relief' ? 'Relief' : 'Regular'}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {formatTime(item.check_in_at)}
            {item.check_out_at && ` - ${formatTime(item.check_out_at)}`}
            {item.duration_mins && ` (${item.duration_mins} min)`}
          </p>
          {item.lesson_note && (
            <p className="text-xs text-slate-400 mt-0.5 truncate">{item.lesson_note}</p>
          )}
        </div>
        <div className="ml-2 mt-0.5">
          {item.synced ? (
            <Check size={16} className="text-green-500" />
          ) : (
            <Upload size={16} className="text-amber-500" />
          )}
        </div>
      </div>
    </div>
  );
}
