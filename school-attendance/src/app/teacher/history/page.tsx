'use client';

import { useEffect, useState } from 'react';
import { db } from '@/lib/db';
import { useProfile } from '@/lib/hooks/use-profile';
import { SyncStatusPill } from '@/components/SyncStatusPill';
import { createClient } from '@/lib/supabase-client';
import { formatTime } from '@/lib/utils';
import { Check, Upload, Clock, AlertTriangle, ChevronDown } from 'lucide-react';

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

      const allLocalItems = await db.syncQueue.toArray();
      const localItems = profile ? allLocalItems.filter(i => i.teacher_id === profile.id) : [];
      const classrooms = await db.classrooms.toArray();
      const getDisplayName = (code: string) => classrooms.find(c => c.room_code === code)?.display_name || code;

      for (const item of localItems) {
        history.push({
          id: item.id, room_code: item.room_code, subject: item.subject,
          period_type: item.period_type, check_in_at: item.check_in_at,
          check_out_at: item.check_out_at || null, duration_mins: item.duration_mins || null,
          lesson_note: item.lesson_note || null, status: item.status,
          synced: item.synced === 1, display_name: getDisplayName(item.room_code),
        });
      }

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
                  id: log.id, room_code: log.room_code, subject: log.subject,
                  period_type: log.period_type, check_in_at: log.check_in_at,
                  check_out_at: log.check_out_at, duration_mins: log.duration_mins,
                  lesson_note: log.lesson_note, status: log.status,
                  synced: true, display_name: (log.classrooms as Record<string, string>)?.display_name || log.room_code,
                });
              }
            }
          }
        } catch { /* offline */ }
      }

      history.sort((a, b) => new Date(b.check_in_at).getTime() - new Date(a.check_in_at).getTime());
      setHasMore(history.length > pageLimit);
      setItems(history.slice(0, pageLimit));
      setLoading(false);
    }
    load();
  }, [profile, pageLimit]);

  const handleLoadMore = () => { setLoadingMore(true); setPageLimit(p => p + 20); };
  useEffect(() => { if (loadingMore) setLoadingMore(false); }, [items, loadingMore]);

  const todayStr = new Date().toISOString().split('T')[0];
  const todayItems = items.filter(i => i.check_in_at.startsWith(todayStr));
  const olderItems = items.filter(i => !i.check_in_at.startsWith(todayStr));
  const todayMins = todayItems.reduce((s, i) => s + (i.duration_mins || 0), 0);
  const syncedCount = todayItems.filter(i => i.synced).length;
  const pendingCount = todayItems.filter(i => !i.synced).length;

  return (
    <div>
      {/* Compact Header */}
      <header className="bg-white border-b border-[#E2E8F0] px-4 py-2.5 flex items-center justify-between">
        <h1 className="font-bold text-sm text-[#0F172A]">Attendance History</h1>
        <SyncStatusPill />
      </header>

      <main className="px-4 py-3 max-w-lg mx-auto">
        {/* KPI Bar */}
        <div className="bg-white border border-[#E2E8F0] rounded-xl mb-3 overflow-hidden">
          <div className="px-3 py-1.5 bg-[#F8FAFC] border-b border-[#E2E8F0]">
            <p className="text-[10px] font-semibold text-[#64748B] uppercase tracking-wider">Today</p>
          </div>
          <div className="grid grid-cols-4 divide-x divide-[#E2E8F0]">
            <div className="px-2 py-2 text-center">
              <p className="text-base font-black text-[#0F172A] tabular-nums">{todayItems.length}</p>
              <p className="text-[9px] text-[#64748B] leading-tight">Periods</p>
            </div>
            <div className="px-2 py-2 text-center">
              <p className="text-base font-black text-[#0F172A] tabular-nums">{todayMins}</p>
              <p className="text-[9px] text-[#64748B] leading-tight">Minutes</p>
            </div>
            <div className="px-2 py-2 text-center">
              <p className="text-base font-black text-[#059669] tabular-nums">{syncedCount}</p>
              <p className="text-[9px] text-[#64748B] leading-tight">Synced</p>
            </div>
            <div className="px-2 py-2 text-center">
              <p className="text-base font-black text-[#D97706] tabular-nums">{pendingCount}</p>
              <p className="text-[9px] text-[#64748B] leading-tight">Pending</p>
            </div>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-16">
            <div className="w-6 h-6 border-2 border-[#1D4ED8] border-t-transparent rounded-full animate-spin" />
          </div>
        ) : items.length === 0 ? (
          <div className="text-center py-16">
            <Clock size={28} className="mx-auto mb-2 text-[#CBD5E1]" />
            <p className="text-xs text-[#94A3B8]">No attendance records yet</p>
          </div>
        ) : (
          <>
            {todayItems.length > 0 && (
              <div className="mb-4">
                <p className="text-[10px] font-semibold text-[#64748B] uppercase tracking-wider mb-1.5 px-1">Today</p>
                <div className="space-y-1.5">
                  {todayItems.map(item => <HistoryRow key={item.id} item={item} />)}
                </div>
              </div>
            )}
            {olderItems.length > 0 && (
              <div>
                <p className="text-[10px] font-semibold text-[#64748B] uppercase tracking-wider mb-1.5 px-1">Earlier</p>
                <div className="space-y-1.5">
                  {olderItems.map(item => <HistoryRow key={item.id} item={item} />)}
                </div>
              </div>
            )}
            {hasMore && (
              <button onClick={handleLoadMore} disabled={loadingMore}
                className="w-full py-2.5 mt-3 bg-white border border-[#E2E8F0] rounded-xl text-xs font-medium text-[#64748B] active:bg-slate-50 disabled:opacity-50 flex items-center justify-center gap-1">
                <ChevronDown size={14} />
                {loadingMore ? 'Loading...' : 'Load More'}
              </button>
            )}
          </>
        )}
      </main>
    </div>
  );
}

function HistoryRow({ item }: { item: HistoryItem }) {
  const isActive = item.status === 'active';
  const isAutoClose = item.status === 'auto_closed';

  return (
    <div className={`bg-white border rounded-lg overflow-hidden flex ${
      !item.synced ? 'border-[#F59E0B]/40' : isActive ? 'border-[#059669]/40' : 'border-[#E2E8F0]'
    }`}>
      {/* Left accent */}
      <div className={`w-1 shrink-0 ${
        isActive ? 'bg-[#059669]' : !item.synced ? 'bg-[#F59E0B]' : isAutoClose ? 'bg-[#EF4444]' : 'bg-[#059669]'
      }`} />

      <div className="flex-1 px-3 py-2 min-w-0">
        {/* Primary row */}
        <div className="flex items-center justify-between gap-2">
          <p className="font-semibold text-sm text-[#0F172A] truncate">{item.display_name || item.room_code}</p>
          <div className="flex items-center gap-1.5 shrink-0 tabular-nums">
            <span className="text-xs text-[#64748B]">
              {formatTime(item.check_in_at)}
              {item.check_out_at && ` – ${formatTime(item.check_out_at)}`}
            </span>
            {item.duration_mins != null && (
              <span className="text-xs font-bold text-[#0F172A] tabular-nums">{item.duration_mins}m</span>
            )}
          </div>
        </div>

        {/* Secondary row */}
        <div className="flex items-center justify-between mt-1">
          <div className="flex items-center gap-1 flex-wrap">
            <span className="text-[10px] font-semibold bg-[#1D4ED8]/10 text-[#1D4ED8] px-1.5 py-0.5 rounded">{item.subject}</span>
            <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded ${
              item.period_type === 'relief' ? 'bg-[#F59E0B]/10 text-[#D97706]' :
              item.period_type === 'double_period' ? 'bg-purple-100 text-purple-700' :
              'bg-[#F1F5F9] text-[#64748B]'
            }`}>
              {item.period_type === 'double_period' ? 'Double' : item.period_type === 'relief' ? 'Relief' : 'Regular'}
            </span>
            {isActive && <span className="text-[10px] font-semibold bg-[#059669]/10 text-[#059669] px-1.5 py-0.5 rounded">Active</span>}
            {isAutoClose && <span className="text-[10px] font-semibold bg-red-100 text-red-600 px-1.5 py-0.5 rounded flex items-center gap-0.5"><AlertTriangle size={9} />Auto</span>}
          </div>
          <div className="shrink-0 ml-1">
            {item.synced ? (
              <Check size={14} className="text-[#059669]" />
            ) : (
              <Upload size={14} className="text-[#F59E0B]" />
            )}
          </div>
        </div>

        {/* Lesson note */}
        {item.lesson_note && (
          <p className="text-[10px] text-[#94A3B8] mt-0.5 truncate italic">&ldquo;{item.lesson_note}&rdquo;</p>
        )}
      </div>
    </div>
  );
}
