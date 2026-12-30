'use client';

import { useEffect, useState } from 'react';
import { db, type ActiveSession, type CachedTimetableSlot } from '@/lib/db';
import { useProfile } from '@/lib/hooks/use-profile';
import { SyncStatusPill } from '@/components/SyncStatusPill';
import { createClient } from '@/lib/supabase-client';
import { activeSessionDurationMins, DEFAULT_SINGLE_PERIOD_DURATION_MINS } from '@/lib/session-duration';
import { formatTime, getSchoolDateKey } from '@/lib/utils';
import { Check, Upload, Clock, AlertTriangle, ChevronDown } from 'lucide-react';

interface HistoryItem {
  id: string;
  teacher_id: string;
  room_code: string;
  subject: string;
  period_type: ActiveSession['period_type'];
  check_in_at: string;
  check_out_at: string | null;
  duration_mins: number | null;
  lesson_note: string | null;
  status: string;
  synced: boolean;
  display_name?: string;
  is_overdue: boolean;
}

function isOverdueSession(item: HistoryItem, slots: CachedTimetableSlot[], now: Date) {
  if (item.status !== 'active' || item.check_out_at) return false;
  const checkIn = new Date(item.check_in_at);
  if (getSchoolDateKey(checkIn) !== getSchoolDateKey(now)) return true;

  const session: ActiveSession = {
    id: item.id,
    teacher_id: item.teacher_id,
    room_code: item.room_code,
    display_name: item.display_name || item.room_code,
    subject: item.subject,
    period_type: item.period_type,
    check_in_at: item.check_in_at,
    is_double: item.period_type === 'double_period',
    duration_mins: item.duration_mins ?? undefined,
  };
  const expectedDuration = activeSessionDurationMins(session, slots) ??
    (item.period_type === 'double_period' ? DEFAULT_SINGLE_PERIOD_DURATION_MINS * 2 : DEFAULT_SINGLE_PERIOD_DURATION_MINS);
  return now.getTime() - checkIn.getTime() >= expectedDuration * 60000;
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
          id: item.id, teacher_id: item.teacher_id, room_code: item.room_code, subject: item.subject,
          period_type: item.period_type, check_in_at: item.check_in_at,
          check_out_at: item.check_out_at || null, duration_mins: item.duration_mins || null,
          lesson_note: item.lesson_note || null, status: item.status,
          synced: item.synced === 1, display_name: getDisplayName(item.room_code),
          is_overdue: false,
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
              const serverItem: HistoryItem = {
                id: log.id, teacher_id: log.teacher_id, room_code: log.room_code, subject: log.subject,
                period_type: log.period_type, check_in_at: log.check_in_at,
                check_out_at: log.check_out_at, duration_mins: log.duration_mins,
                lesson_note: log.lesson_note, status: log.status,
                synced: true, display_name: (log.classrooms as Record<string, string>)?.display_name || log.room_code,
                is_overdue: false,
              };
              const localIndex = history.findIndex(item => item.id === log.id);
              if (localIndex === -1) history.push(serverItem);
              else if (history[localIndex].synced) history[localIndex] = serverItem;
            }
          }
        } catch { /* offline */ }
      }

      history.sort((a, b) => new Date(b.check_in_at).getTime() - new Date(a.check_in_at).getTime());
      const timetable = await db.timetableSlots.toArray();
      const now = new Date();
      for (const item of history) item.is_overdue = isOverdueSession(item, timetable, now);
      setHasMore(history.length > pageLimit);
      setItems(history.slice(0, pageLimit));
      setLoading(false);
      setLoadingMore(false);
    }
    load();
  }, [profile, pageLimit]);

  const handleLoadMore = () => { setLoadingMore(true); setPageLimit(p => p + 20); };

  const todayKey = getSchoolDateKey(new Date());
  const todayItems = items.filter(i => getSchoolDateKey(new Date(i.check_in_at)) === todayKey);
  const olderItems = items.filter(i => getSchoolDateKey(new Date(i.check_in_at)) !== todayKey);
  const activeItems = items.filter(i => i.status === 'active' && !i.check_out_at);
  const inPeriodItems = activeItems.filter(i => !i.is_overdue);
  const overdueItems = activeItems.filter(i => i.is_overdue);
  const todayCompletedItems = todayItems.filter(i => !activeItems.includes(i));
  const olderCompletedItems = olderItems.filter(i => !activeItems.includes(i));
  const todayMins = todayItems.reduce((sum, item) =>
    sum + (item.check_out_at ? item.duration_mins || 0 : 0), 0);
  const syncedCount = todayItems.filter(i => i.synced).length;
  const pendingCount = todayItems.filter(i => !i.synced).length;

  return (
    <div>
      {/* Compact Header */}
      <header className="flex items-center justify-between border-b border-slate-700/70 bg-[#111A2A] px-4 py-2.5">
        <h1 className="text-sm font-bold text-slate-50">Attendance History</h1>
        <SyncStatusPill variant="dark" />
      </header>

      <main className="teacher-theme-page mx-auto max-w-lg px-4 py-3 text-white">
        {/* KPI Bar */}
        <div className="mb-3 overflow-hidden rounded-xl border border-slate-700/80 bg-[#151F30]">
          <div className="border-b border-slate-700/80 bg-[#111A2A] px-3 py-1.5">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Today</p>
          </div>
          <div className="grid grid-cols-4 divide-x divide-slate-700/80">
            <div className="px-2 py-2 text-center">
              <p className="text-base font-black tabular-nums text-slate-100">{todayItems.length}</p>
              <p className="text-[9px] leading-tight text-slate-400">Periods</p>
            </div>
            <div className="px-2 py-2 text-center">
              <p className="text-base font-black tabular-nums text-slate-100">{todayMins}</p>
              <p className="text-[9px] leading-tight text-slate-400">Completed min</p>
            </div>
            <div className="px-2 py-2 text-center">
              <p className="text-base font-black tabular-nums text-emerald-300">{syncedCount}</p>
              <p className="text-[9px] leading-tight text-slate-400">Synced</p>
            </div>
            <div className="px-2 py-2 text-center">
              <p className="text-base font-black tabular-nums text-amber-300">{pendingCount}</p>
              <p className="text-[9px] leading-tight text-slate-400">Pending</p>
            </div>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-16">
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-[#54A6FF] border-t-transparent" />
          </div>
        ) : items.length === 0 ? (
          <div className="text-center py-16">
            <Clock size={28} className="mx-auto mb-2 text-slate-500" />
            <p className="text-xs text-slate-400">No attendance records yet</p>
          </div>
        ) : (
          <>
            {inPeriodItems.length > 0 && (
              <div className="mb-4">
                <p className="mb-1.5 px-1 text-[10px] font-semibold uppercase tracking-wider text-emerald-300">Active (In Period)</p>
                <div className="space-y-1.5">
                  {inPeriodItems.map(item => <HistoryRow key={item.id} item={item} />)}
                </div>
              </div>
            )}
            {overdueItems.length > 0 && (
              <div className="mb-4">
                <p className="mb-1.5 px-1 text-[10px] font-semibold uppercase tracking-wider text-amber-300">Overdue / Missing Checkout</p>
                <div className="space-y-1.5">
                  {overdueItems.map(item => <HistoryRow key={item.id} item={item} />)}
                </div>
              </div>
            )}
            {todayCompletedItems.length > 0 && (
              <div className="mb-4">
                <p className="mb-1.5 px-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">Today</p>
                <div className="space-y-1.5">
                  {todayCompletedItems.map(item => <HistoryRow key={item.id} item={item} />)}
                </div>
              </div>
            )}
            {olderCompletedItems.length > 0 && (
              <div>
                <p className="mb-1.5 px-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">Earlier</p>
                <div className="space-y-1.5">
                  {olderCompletedItems.map(item => <HistoryRow key={item.id} item={item} />)}
                </div>
              </div>
            )}
            {hasMore && (
              <button onClick={handleLoadMore} disabled={loadingMore}
                className="mt-3 flex w-full items-center justify-center gap-1 rounded-xl border border-slate-700/80 bg-[#151F30] py-2.5 text-xs font-medium text-slate-300 active:bg-slate-800 disabled:opacity-50">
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
  const isActive = item.status === 'active' && !item.check_out_at;
  const isAutoClose = item.status === 'auto_closed';
  const isOverdue = isActive && item.is_overdue;
  const displayedDuration = isActive ? null : item.duration_mins;

  return (
    <div className={`flex overflow-hidden rounded-lg border bg-[#151F30] ${
      isOverdue ? 'border-amber-400/50' : !item.synced ? 'border-amber-400/40' : isActive ? 'border-emerald-400/40' : 'border-slate-700/80'
    }`}>
      {/* Left accent */}
      <div className={`w-1 shrink-0 ${
        isOverdue ? 'bg-amber-400' : isActive ? 'bg-emerald-400' : !item.synced ? 'bg-amber-400' : isAutoClose ? 'bg-red-400' : 'bg-emerald-400'
      }`} />

      <div className="min-w-0 flex-1 px-3 py-2">
        {/* Primary row */}
        <div className="flex items-center justify-between gap-2">
          <p className="truncate text-sm font-semibold text-slate-100">{item.display_name || item.room_code}</p>
          <div className="flex shrink-0 items-center gap-1.5 tabular-nums">
            <span className="text-xs text-slate-400">
              {formatTime(item.check_in_at)}
              {item.check_out_at && ` – ${formatTime(item.check_out_at)}`}
            </span>
            {displayedDuration != null && (
              <span className="text-xs font-bold tabular-nums text-slate-100">{displayedDuration}m</span>
            )}
          </div>
        </div>

        {/* Secondary row */}
        <div className="mt-1 flex items-center justify-between">
          <div className="flex flex-wrap items-center gap-1">
            <span className="rounded bg-blue-400/10 px-1.5 py-0.5 text-[10px] font-semibold text-blue-300">{item.subject}</span>
            <span className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
              item.period_type === 'relief' ? 'bg-amber-400/10 text-amber-300' :
              item.period_type === 'double_period' ? 'bg-purple-400/10 text-purple-300' :
              'bg-slate-700 text-slate-300'
            }`}>
              {item.period_type === 'double_period' ? 'Double' : item.period_type === 'relief' ? 'Relief' : 'Regular'}
            </span>
            {isActive && !isOverdue && <span className="rounded bg-emerald-400/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">Active (In Period)</span>}
            {isOverdue && <span className="rounded bg-amber-400/10 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">Overdue / Missing Checkout</span>}
            {isAutoClose && <span className="flex items-center gap-0.5 rounded bg-red-400/10 px-1.5 py-0.5 text-[10px] font-semibold text-red-300"><AlertTriangle size={9} />Auto</span>}
          </div>
          <div className="shrink-0 ml-1">
            {item.synced ? (
              <Check size={14} className="text-emerald-300" />
            ) : (
              <Upload size={14} className="text-amber-300" />
            )}
          </div>
        </div>

        {/* Lesson note */}
        {item.lesson_note && (
          <p className="mt-0.5 truncate text-[10px] italic text-slate-400">&ldquo;{item.lesson_note}&rdquo;</p>
        )}
      </div>
    </div>
  );
}
