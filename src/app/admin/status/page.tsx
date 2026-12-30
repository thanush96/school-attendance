'use client';

import { useState, useEffect, useCallback } from 'react';
import { createClient } from '@/lib/supabase-client';
import type { Classroom, AttendanceLog } from '@/lib/types';
import { useRouter } from 'next/navigation';
import { RefreshCw, Users, BookOpen, Clock, GraduationCap, ScanLine, Eye, Camera } from 'lucide-react';
import { QRScanner } from '@/components/QRScanner';
import { getSchoolDateKey } from '@/lib/utils';

const GRADES = [6, 7, 8, 9, 10, 11, 12, 13];

interface ActiveVisit {
  id: string;
  room_code: string;
  purpose: string;
  notes: string | null;
  started_at: string;
  classroom_name: string;
}

function elapsedMins(checkInAt: string) {
  return Math.floor((Date.now() - new Date(checkInAt).getTime()) / 60000);
}

function isInCurrentPeriod(log: AttendanceLog) {
  const checkIn = new Date(log.check_in_at);
  if (getSchoolDateKey(checkIn) !== getSchoolDateKey(new Date())) return false;
  const expectedDuration = log.duration_mins && log.duration_mins > 0
    ? log.duration_mins
    : log.period_type === 'double_period' ? 80 : 40;
  return elapsedMins(log.check_in_at) < expectedDuration;
}

export default function LiveStatusPage() {
  const router = useRouter();
  const [classrooms, setClassrooms] = useState<Classroom[]>([]);
  const [activeLogs, setActiveLogs] = useState<AttendanceLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastRefresh, setLastRefresh] = useState<Date>(new Date());
  const [, setTick] = useState(0);

  // Active principal visit
  const [activeVisit, setActiveVisit] = useState<ActiveVisit | null>(null);
  const [endingVisit, setEndingVisit] = useState(false);
  const [visitRemarks, setVisitRemarks] = useState('');
  const [showRemarksInput, setShowRemarksInput] = useState(false);
  const [resolveLog, setResolveLog] = useState<AttendanceLog | null>(null);
  const [resolveReason, setResolveReason] = useState('');
  const [resolveError, setResolveError] = useState('');
  const [resolving, setResolving] = useState(false);

  const fetchData = useCallback(async () => {
    try {
      const supabase = createClient();

      const { data: rooms } = await supabase.from('classrooms').select('*').order('grade').order('room_code');
      if (rooms) setClassrooms(rooms);

      const { data: logs } = await supabase
        .from('attendance_logs')
        .select('*, profiles(full_name, staff_id, phone, title), classrooms(display_name, grade)')
        .eq('status', 'active')
        .is('check_out_at', null)
        .order('check_in_at', { ascending: false });

      if (logs) {
        setActiveLogs(logs.map((l: Record<string, unknown>) => ({
          ...l,
          teacher_name: (l.profiles as Record<string, string>)?.full_name,
          teacher_staff_id: (l.profiles as Record<string, string>)?.staff_id,
          teacher_phone: (l.profiles as Record<string, string>)?.phone,
          teacher_title: (l.profiles as Record<string, string>)?.title,
        })) as unknown as AttendanceLog[]);
      }

      // Fetch active visit (ended_at IS NULL) for current user
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const { data: visits } = await supabase
          .from('classroom_visits')
          .select('id, room_code, purpose, notes, started_at, classrooms(display_name)')
          .eq('visitor_id', user.id)
          .is('ended_at', null)
          .order('started_at', { ascending: false })
          .limit(1);

        if (visits && visits.length > 0) {
          const v = visits[0];
          setActiveVisit({
            id: v.id,
            room_code: v.room_code,
            purpose: v.purpose,
            notes: v.notes,
            started_at: v.started_at,
            classroom_name: (v.classrooms as unknown as Record<string, string>)?.display_name || v.room_code,
          });
        } else {
          setActiveVisit(null);
        }
      }

      setLastRefresh(new Date());
    } catch (e) {
      console.error('Failed to fetch status:', e);
    } finally {
      setLoading(false);
    }
  }, []);

  const handleEndVisit = async () => {
    if (!activeVisit || endingVisit) return;
    setEndingVisit(true);
    try {
      const res = await fetch('/api/visits', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: activeVisit.id, remarks: visitRemarks || null }),
      });
      if (res.ok) {
        setActiveVisit(null);
        setVisitRemarks('');
        setShowRemarksInput(false);
      }
    } finally {
      setEndingVisit(false);
    }
  };

  const handleForceCheckout = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!resolveLog || !resolveReason.trim() || resolving) return;
    setResolving(true);
    setResolveError('');
    try {
      const response = await fetch('/api/attendance/logs', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          log_id: resolveLog.id,
          force_checkout: true,
          reason: resolveReason.trim(),
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Unable to resolve this session.');
      setResolveLog(null);
      setResolveReason('');
      await fetchData();
    } catch (error) {
      setResolveError(error instanceof Error ? error.message : String(error));
    } finally {
      setResolving(false);
    }
  };

  useEffect(() => {
    const initialFetch = window.setTimeout(() => void fetchData(), 0);
    const interval = setInterval(fetchData, 10000);
    return () => {
      window.clearTimeout(initialFetch);
      clearInterval(interval);
    };
  }, [fetchData]);

  // Tick every 30s to update elapsed times
  useEffect(() => {
    const t = setInterval(() => setTick(n => n + 1), 30000);
    return () => clearInterval(t);
  }, []);

  const getActiveLog = (roomCode: string) => activeLogs.find(l => l.room_code === roomCode);

  const activeCount = new Set(activeLogs.filter(isInCurrentPeriod).map(log => log.room_code)).size;
  const overdueCount = activeLogs.filter(log => !isInCurrentPeriod(log)).length;
  const emptyCount = Math.max(classrooms.length - activeCount, 0);
  const now = new Date();
  const timeStr = now.toLocaleTimeString('en-LK', { hour: '2-digit', minute: '2-digit' });
  const dateStr = now.toLocaleDateString('en-LK', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <div className="text-center">
          <div className="w-10 h-10 border-4 border-blue-200 border-t-blue-600 rounded-full animate-spin mx-auto mb-3" />
          <p className="text-sm text-slate-400">Loading live status...</p>
        </div>
      </div>
    );
  }

  return (
    <main className="p-4 lg:p-8">
      {/* School Header */}
      <div className="bg-gradient-to-r from-slate-800 to-slate-900 rounded-2xl p-5 lg:p-6 mb-6 text-white">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-3 mb-1">
              <img src="/school-logo.png" alt="School Logo" className="w-10 h-10 lg:w-12 lg:h-12 rounded-lg object-contain bg-white p-0.5" />
              <h1 className="text-lg lg:text-xl font-bold">BT/KK/Palchenai Tamil Maha Vidyalayam</h1>
            </div>
            <p className="text-slate-400 text-sm">{dateStr}</p>
          </div>
          <div className="flex items-center gap-6">
            {/* Stats */}
            <div className="flex items-center gap-5">
              <div className="text-center">
                <div className={`text-3xl font-black ${activeCount > 0 ? 'text-green-400' : 'text-slate-500'}`}>{activeCount}</div>
                <div className="text-[10px] text-slate-400 uppercase tracking-wider mt-0.5">Active (In Period)</div>
              </div>
              <div className="w-px h-10 bg-slate-700" />
              <div className="text-center">
                <div className={`text-3xl font-black ${overdueCount > 0 ? 'text-amber-300' : 'text-slate-500'}`}>{overdueCount}</div>
                <div className="text-[10px] text-slate-400 uppercase tracking-wider mt-0.5">Needs Checkout</div>
              </div>
              <div className="w-px h-10 bg-slate-700" />
              <div className="text-center">
                <div className={`text-3xl font-black ${emptyCount > 0 ? 'text-red-400' : 'text-green-400'}`}>{emptyCount}</div>
                <div className="text-[10px] text-slate-400 uppercase tracking-wider mt-0.5">Empty</div>
              </div>
              <div className="w-px h-10 bg-slate-700" />
              <div className="text-center">
                <div className="text-3xl font-black text-white">{classrooms.length}</div>
                <div className="text-[10px] text-slate-400 uppercase tracking-wider mt-0.5">Total</div>
              </div>
            </div>
            {/* Actions */}
            <div className="flex items-center gap-2">
              <div className="text-right">
                <p className="text-xs text-slate-400">{timeStr}</p>
              </div>
              <button onClick={fetchData} className="p-2 bg-slate-700 hover:bg-slate-600 rounded-lg transition-colors">
                <RefreshCw size={16} />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Active Visit Banner */}
      {activeVisit && (
        <div className="bg-emerald-50 border-2 border-emerald-300 rounded-2xl p-4 mb-6 animate-pulse-once">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 bg-emerald-500 rounded-full flex items-center justify-center shrink-0">
              <Eye size={20} className="text-white" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-bold text-emerald-900 text-sm">Visit in Progress</h3>
                <span className="flex items-center gap-1">
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                  </span>
                </span>
              </div>
              <p className="text-sm text-emerald-800 mt-0.5">
                <strong>{activeVisit.classroom_name}</strong> &middot; {activeVisit.purpose}
              </p>
              <p className="text-xs text-emerald-600 mt-0.5">
                Started {new Date(activeVisit.started_at).toLocaleTimeString('en-LK', { hour: '2-digit', minute: '2-digit' })} &middot; {elapsedMins(activeVisit.started_at)} min ago
              </p>

              {showRemarksInput ? (
                <div className="mt-3 space-y-2">
                  <textarea
                    value={visitRemarks}
                    onChange={e => setVisitRemarks(e.target.value)}
                    rows={2}
                    className="w-full px-3 py-2 border border-emerald-300 rounded-lg text-sm focus:ring-2 focus:ring-emerald-500 outline-none resize-none"
                    placeholder="Observation remarks (optional)..."
                  />
                  <div className="flex gap-2">
                    <button
                      onClick={handleEndVisit}
                      disabled={endingVisit}
                      className="flex-1 py-2 bg-red-600 text-white rounded-lg text-sm font-semibold active:bg-red-700 disabled:opacity-50"
                    >
                      {endingVisit ? 'Ending...' : 'End Visit'}
                    </button>
                    <button
                      onClick={() => setShowRemarksInput(false)}
                      className="px-3 py-2 border border-emerald-300 text-emerald-700 rounded-lg text-sm font-medium"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex gap-2 mt-3">
                  <button
                    onClick={() => setShowRemarksInput(true)}
                    className="px-4 py-2 bg-red-600 text-white rounded-lg text-sm font-semibold active:bg-red-700"
                  >
                    End Visit
                  </button>
                  <button
                    onClick={handleEndVisit}
                    disabled={endingVisit}
                    className="px-4 py-2 border border-emerald-300 text-emerald-700 rounded-lg text-sm font-medium active:bg-emerald-100 disabled:opacity-50"
                  >
                    {endingVisit ? 'Ending...' : 'Quick End (no remarks)'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Scan QR Button - Mobile Only */}
      <div className="mb-4 md:hidden">
        <QRScanner onScan={(roomCode) => router.push(`/scan?room=${roomCode}`)} />
      </div>

      {/* Quick Stats Cards - Mobile */}
      <div className="grid grid-cols-4 gap-2 mb-6 md:hidden">
        <div className="bg-green-50 border border-green-200 rounded-xl p-3 text-center">
          <p className="text-2xl font-bold text-green-600">{activeCount}</p>
          <p className="text-[10px] text-green-700 font-medium uppercase">In Period</p>
        </div>
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-center">
          <p className="text-2xl font-bold text-amber-600">{overdueCount}</p>
          <p className="text-[10px] text-amber-700 font-medium uppercase">Needs Checkout</p>
        </div>
        <div className="bg-red-50 border border-red-200 rounded-xl p-3 text-center">
          <p className="text-2xl font-bold text-red-500">{emptyCount}</p>
          <p className="text-[10px] text-red-600 font-medium uppercase">Empty</p>
        </div>
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-center">
          <p className="text-2xl font-bold text-slate-700">{classrooms.length}</p>
          <p className="text-[10px] text-slate-500 font-medium uppercase">Total</p>
        </div>
      </div>

      {/* Classroom Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {classrooms.map(room => {
          const log = getActiveLog(room.room_code);
          const isActive = !!log && isInCurrentPeriod(log);
          const needsCheckout = !!log && !isActive;

          return (
            <div
              key={room.id}
              className={`rounded-2xl border-2 overflow-hidden transition-all hover:shadow-lg ${
                isActive
                  ? 'border-green-300 bg-white shadow-green-100'
                  : needsCheckout
                    ? 'border-amber-300 bg-white shadow-amber-100'
                  : 'border-slate-200 bg-white'
              }`}
            >
              {/* Card Header */}
              <div className={`px-4 py-3 ${isActive ? 'bg-green-500' : needsCheckout ? 'bg-amber-500' : 'bg-slate-100'}`}>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <BookOpen size={14} className={isActive || needsCheckout ? 'text-white/80' : 'text-slate-400'} />
                    <h3 className={`font-bold text-sm ${isActive || needsCheckout ? 'text-white' : 'text-slate-700'}`}>{room.display_name}</h3>
                  </div>
                  {isActive ? (
                    <span className="flex items-center gap-1.5">
                      <span className="relative flex h-2.5 w-2.5">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75" />
                        <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-white" />
                      </span>
                      <span className="text-[10px] font-bold text-green-100 uppercase tracking-wider">Live</span>
                    </span>
                  ) : needsCheckout ? (
                    <span className="text-[10px] font-bold text-amber-50 uppercase tracking-wider">Needs Checkout</span>
                  ) : (
                    <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Empty</span>
                  )}
                </div>
              </div>

              {/* Card Body */}
              <div className="px-4 py-3">
                {log ? (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <Users size={13} className="text-slate-400" />
                      <p className="text-sm font-semibold text-slate-800">
                        {(log as unknown as Record<string, string>).teacher_title || ''} {log.teacher_name}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs bg-blue-100 text-blue-700 px-2.5 py-1 rounded-full font-medium">{log.subject}</span>
                      {log.period_type === 'relief' && (
                        <span className="text-xs bg-amber-100 text-amber-700 px-2.5 py-1 rounded-full font-medium">Relief</span>
                      )}
                      {log.period_type === 'double_period' && (
                        <span className="text-xs bg-purple-100 text-purple-700 px-2.5 py-1 rounded-full font-medium">Double</span>
                      )}
                      {log.mismatch_reason && (() => {
                        const reason = log.mismatch_reason;
                        const badges: { label: string; cls: string }[] = [];
                        if (reason.includes('unapproved_grade')) badges.push({ label: 'Unapproved Grade', cls: 'bg-red-100 text-red-700' });
                        if (reason.includes('timetable_mismatch')) badges.push({ label: 'Timetable Mismatch', cls: 'bg-orange-100 text-orange-700' });
                        if (reason.includes('free_period')) badges.push({ label: 'Free Period', cls: 'bg-orange-100 text-orange-700' });
                        if (reason.includes('swap')) badges.push({ label: 'Swap', cls: 'bg-cyan-100 text-cyan-700' });
                        if (reason.includes('extra_class')) badges.push({ label: 'Extra Class', cls: 'bg-indigo-100 text-indigo-700' });
                        if (reason.includes('practical')) badges.push({ label: 'Practical', cls: 'bg-teal-100 text-teal-700' });
                        if (reason.includes('exam')) badges.push({ label: 'Exam', cls: 'bg-slate-200 text-slate-700' });
                        return badges.map(b => <span key={b.label} className={`text-xs px-2.5 py-1 rounded-full font-medium ${b.cls}`}>{b.label}</span>);
                      })()}
                    </div>
                    <div className="flex items-center justify-between pt-1 border-t border-slate-100">
                      <div className="flex items-center gap-1.5 text-xs text-slate-500">
                        <Clock size={12} />
                        Since {new Date(log.check_in_at).toLocaleTimeString('en-LK', { hour: '2-digit', minute: '2-digit' })}
                      </div>
                      <span className="text-xs font-bold text-green-600">{elapsedMins(log.check_in_at)} min</span>
                    </div>
                    {needsCheckout && (
                      <p className="text-xs font-semibold text-amber-700">Overdue / Missing Checkout</p>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setResolveLog(log);
                        setResolveReason('');
                        setResolveError('');
                      }}
                      className="w-full rounded-lg border border-amber-300 px-3 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-50"
                    >
                      Force Check Out / Resolve
                    </button>
                  </div>
                ) : (
                  <div className="py-3 text-center">
                    <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center mx-auto mb-2">
                      <Users size={18} className="text-slate-300" />
                    </div>
                    <p className="text-xs text-slate-400 font-medium">No teacher currently</p>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {resolveLog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleForceCheckout}
            role="dialog"
            aria-modal="true"
            aria-labelledby="resolve-session-title"
            className="w-full max-w-md space-y-4 rounded-2xl bg-white p-5 shadow-xl"
          >
            <div>
              <h2 id="resolve-session-title" className="text-lg font-bold text-slate-900">Force Check Out / Resolve</h2>
              <p className="mt-1 text-sm text-slate-600">
                {resolveLog.teacher_name} · {resolveLog.classroom_display_name || resolveLog.room_code}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Checkout will be recorded at the current server time. This does not auto-check out other sessions.
              </p>
            </div>
            <label className="block text-sm font-medium text-slate-700">
              Resolution reason
              <textarea
                value={resolveReason}
                onChange={event => setResolveReason(event.target.value)}
                required
                minLength={3}
                rows={3}
                className="mt-1 w-full resize-none rounded-lg border border-slate-300 px-3 py-2"
                placeholder="Explain why this open session is being resolved"
              />
            </label>
            {resolveError && <p className="text-sm text-red-600" role="alert">{resolveError}</p>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResolveLog(null)}
                disabled={resolving}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={resolving || resolveReason.trim().length < 3}
                className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
              >
                {resolving ? 'Resolving…' : 'Confirm Check Out'}
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
