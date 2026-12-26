'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { db, type ActiveSession, type CachedTimetableSlot } from '@/lib/db';
import { useProfile } from '@/lib/hooks/use-profile';
import { QRScanner } from '@/components/QRScanner';
import { startAutoSync } from '@/lib/sync-engine';
import { useOnlineStatus } from '@/lib/hooks/use-online-status';
import { formatTime } from '@/lib/utils';
import { LogOut, Calendar, ClockArrowDown, QrCode, Wifi, WifiOff } from 'lucide-react';

const PERIOD_DURATION_MINS = 40;
const DOUBLE_PERIOD_DURATION_MINS = 80;

export default function TeacherHomePage() {
  const { profile, loading } = useProfile();
  const [activeSessions, setActiveSessions] = useState<ActiveSession[]>([]);
  const [todayCount, setTodayCount] = useState(0);
  const [nextSlot, setNextSlot] = useState<CachedTimetableSlot | null>(null);
  const [currentSlot, setCurrentSlot] = useState<CachedTimetableSlot | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [pendingCount, setPendingCount] = useState(0);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const isOnline = useOnlineStatus();
  const router = useRouter();

  useEffect(() => { startAutoSync(); }, []);

  useEffect(() => {
    const load = async () => {
      const all = await db.activeSessions.toArray();
      const mine = profile ? all.filter(s => !s.teacher_id || s.teacher_id === profile.id) : all;
      setActiveSessions(mine);

      if (profile) {
        const todayStr = new Date().toISOString().split('T')[0];
        const queue = await db.syncQueue.toArray();
        const todayItems = queue.filter(i => i.teacher_id === profile.id && i.check_in_at.startsWith(todayStr));
        setTodayCount(todayItems.length);
        setPendingCount(queue.filter(i => i.synced === 0).length);

        const dayOfWeek = new Date().getDay();
        if (dayOfWeek >= 1 && dayOfWeek <= 5) {
          const slots = await db.timetableSlots.where('day_of_week').equals(dayOfWeek).toArray();
          const mySlots = slots.filter(s => s.teacher_id === profile.id);
          const now = `${String(new Date().getHours()).padStart(2, '0')}:${String(new Date().getMinutes()).padStart(2, '0')}`;

          const cur = mySlots.find(s => now >= s.start_time && now <= s.end_time);
          setCurrentSlot(cur || null);

          const upcoming = mySlots.filter(s => s.start_time > now).sort((a, b) => a.start_time.localeCompare(b.start_time));
          setNextSlot(upcoming[0] || null);
        }
      }
    };
    load();
    const interval = setInterval(load, 10000);
    return () => clearInterval(interval);
  }, [profile]);

  // High-frequency timer for active session
  useEffect(() => {
    if (activeSessions.length === 0) { setElapsedSec(0); return; }
    const tick = () => {
      const s = activeSessions[0];
      if (s) setElapsedSec(Math.floor((Date.now() - new Date(s.check_in_at).getTime()) / 1000));
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [activeSessions]);

  const handleScan = (roomCode: string) => {
    const s = activeSessions.find(s => s.room_code === roomCode);
    router.push(s ? `/scan?room=${roomCode}&action=checkout&session=${s.id}` : `/scan?room=${roomCode}`);
  };

  const handleLogout = async () => {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
      await db.profiles.clear();
      await db.authSession.clear();
      await db.activeSessions.clear();
    } catch {} finally { router.push('/login'); }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center">
        <div className="w-6 h-6 border-2 border-[#1D4ED8] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const activeSession = activeSessions[0] || null;
  const isActive = !!activeSession;
  const durationMins = isActive
    ? (activeSession.is_double ? DOUBLE_PERIOD_DURATION_MINS : PERIOD_DURATION_MINS)
    : PERIOD_DURATION_MINS;
  const elapsedMins = Math.floor(elapsedSec / 60);
  const isOvertime = elapsedMins >= durationMins;
  const progress = isActive ? Math.min(elapsedSec / (durationMins * 60), 1) : 0;
  const circumference = 2 * Math.PI * 88;

  const fmtTime12 = (t: string) => {
    const [h, m] = t.split(':').map(Number);
    return `${h > 12 ? h - 12 : h || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
  };

  const fmtElapsed = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  const displaySlot = currentSlot || nextSlot;
  const slotLabel = currentSlot ? 'Current Period' : 'Up Next';

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      {/* Header */}
      <header className="bg-white border-b border-slate-200 shrink-0">
        <div className="px-4 py-3 max-w-lg mx-auto space-y-2.5">
          {/* Row 1: Logo + Name/ID + Status icon + Logout icon */}
          <div className="flex items-start gap-3">
            <img src="/school-logo.png" alt="School" className="w-10 h-10 rounded-lg object-contain shrink-0" />
            <div className="flex-1 min-w-0 pt-0.5">
              <h1 className="font-semibold text-[#0F172A] text-[15px] leading-snug break-words">
                {profile?.title} {profile?.full_name}
              </h1>
            </div>
            <div className="flex items-center gap-0.5 shrink-0 pt-1">
              <div
                title={isOnline && pendingCount === 0 ? 'Synced' : isOnline ? `${pendingCount} pending` : 'Offline'}
                aria-label={isOnline && pendingCount === 0 ? 'Synced' : isOnline ? `${pendingCount} pending` : 'Offline'}
                className={`p-2 rounded-lg ${
                  isOnline && pendingCount === 0
                    ? 'text-green-500'
                    : isOnline
                    ? 'text-amber-500'
                    : 'text-slate-400'
                }`}
              >
                {isOnline ? <Wifi size={16} /> : <WifiOff size={16} />}
              </div>
              <button
                onClick={handleLogout}
                disabled={isLoggingOut}
                title="Sign out"
                aria-label="Sign out"
                className="p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors disabled:opacity-50"
              >
                <LogOut size={16} className={isLoggingOut ? 'animate-spin' : ''} />
              </button>
            </div>
          </div>
          {/* Row 3: Subject pills */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 flex-wrap flex-1 min-w-0">
              {(profile?.subjects || []).map(s => (
                <span key={s} className="px-2.5 py-0.5 bg-[#1D4ED8]/8 text-[#1D4ED8] rounded-full text-[11px] font-semibold whitespace-nowrap">{s}</span>
              ))}
            </div>
            <span className="text-[11px] text-[#64748B] tabular-nums font-medium shrink-0 ml-2" aria-label={`Fingerprint ID ${profile?.staff_id}`}>
              FP #{profile?.staff_id}
            </span>
          </div>
        </div>
      </header>

      {/* Main */}
      <main className="flex-1 flex flex-col items-center px-4 py-4 max-w-lg mx-auto w-full gap-3">

        {/* ═══ CIRCULAR HERO ═══ */}
        <div className="flex flex-col items-center pt-2 pb-1">
          {isActive && activeSession ? (
            /* Active: Live timer ring */
            <>
              <div className="relative w-52 h-52">
                <svg viewBox="0 0 200 200" className="w-full h-full -rotate-90">
                  <circle cx="100" cy="100" r="88" fill="none" stroke="#E2E8F0" strokeWidth="8" />
                  <circle
                    cx="100" cy="100" r="88"
                    fill="none"
                    stroke={isOvertime ? '#F59E0B' : '#059669'}
                    strokeWidth="8"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={circumference * (1 - progress)}
                    className="transition-[stroke-dashoffset] duration-1000 ease-linear"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="relative flex h-2 w-2 mb-1.5">
                    <span className="animate-ping absolute h-full w-full rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative rounded-full h-2 w-2 bg-emerald-500" />
                  </span>
                  <p className={`text-3xl font-black tabular-nums ${isOvertime ? 'text-amber-600' : 'text-[#0F172A]'}`}>
                    {fmtElapsed(elapsedSec)}
                  </p>
                  {isOvertime && <p className="text-[10px] font-bold text-amber-600 mt-0.5">+ Overtime</p>}
                  <p className="text-xs text-[#64748B] mt-1.5 font-medium">{activeSession.display_name}</p>
                  <div className="flex items-center gap-1.5 mt-1">
                    <span className="text-[10px] bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded font-medium">{activeSession.subject}</span>
                    {activeSession.period_type === 'relief' && <span className="text-[10px] bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded font-medium">Relief</span>}
                    {activeSession.is_double && <span className="text-[10px] bg-purple-100 text-purple-700 px-1.5 py-0.5 rounded font-medium">Double</span>}
                  </div>
                </div>
              </div>

              <button
                onClick={() => router.push(`/scan?room=${activeSession.room_code}&action=checkout&session=${activeSession.id}`)}
                className="mt-2 px-10 py-3 bg-red-600 text-white rounded-xl text-sm font-bold active:bg-red-700 transition-colors"
              >
                Check Out
              </button>
              <p className="text-[10px] text-[#94A3B8] mt-1.5 tabular-nums">Since {formatTime(activeSession.check_in_at)}</p>
            </>
          ) : (
            /* Idle: Scan QR hero */
            <>
              <div className="relative w-48 h-48 mb-2">
                <svg viewBox="0 0 200 200" className="w-full h-full pointer-events-none">
                  <circle cx="100" cy="100" r="92" fill="none" stroke="#E2E8F0" strokeWidth="2" />
                  <circle cx="100" cy="100" r="82" fill="none" stroke="#BFDBFE" strokeWidth="3" strokeDasharray="8 4" />
                  <circle cx="100" cy="100" r="70" fill="#EFF6FF" />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <QrCode size={40} className="text-[#1D4ED8]" />
                  <p className="text-sm font-bold text-[#1D4ED8] mt-2">Scan QR</p>
                  <p className="text-[10px] text-[#64748B]">Start Class</p>
                </div>
              </div>
              <div className="w-full">
                <QRScanner onScan={handleScan} />
              </div>
            </>
          )}
        </div>

        {/* ═══ NEXT / CURRENT PERIOD CARD ═══ */}
        {displaySlot ? (
          <div className="w-full bg-white border border-[#E2E8F0] rounded-xl px-4 py-3">
            <div className="flex items-center gap-3">
              <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                currentSlot ? 'bg-emerald-50 border border-emerald-200' : 'bg-blue-50 border border-blue-200'
              }`}>
                <span className={`text-sm font-black ${currentSlot ? 'text-emerald-700' : 'text-[#1D4ED8]'}`}>
                  P{displaySlot.period_number}
                </span>
              </div>
              <div className="flex-1 min-w-0">
                <p className={`text-[10px] font-semibold uppercase tracking-wider ${
                  currentSlot ? 'text-emerald-600' : 'text-[#1D4ED8]'
                }`}>{slotLabel}</p>
                <p className="text-sm font-semibold text-[#0F172A] truncate">
                  {displaySlot.subject} &middot; {displaySlot.classroom_display_name || displaySlot.room_code}
                </p>
                <p className="text-[10px] text-[#64748B] tabular-nums">
                  {fmtTime12(displaySlot.start_time)} – {fmtTime12(displaySlot.end_time)}
                </p>
              </div>
            </div>
          </div>
        ) : (
          <div className="w-full bg-white border border-[#E2E8F0] rounded-xl px-4 py-4 text-center">
            <p className="text-xs text-[#94A3B8] font-medium">
              {new Date().getDay() >= 1 && new Date().getDay() <= 5
                ? 'No upcoming class today'
                : 'Weekend — no classes'}
            </p>
          </div>
        )}

        {/* ═══ TODAY'S SUMMARY ═══ */}
        <div className="w-full bg-white border border-[#E2E8F0] rounded-xl">
          <div className="grid grid-cols-3 divide-x divide-[#E2E8F0]">
            <div className="px-3 py-2.5 text-center">
              <p className="text-lg font-black text-[#0F172A] tabular-nums">{todayCount}</p>
              <p className="text-[10px] text-[#64748B]">Periods</p>
            </div>
            <div className="px-3 py-2.5 text-center">
              <p className={`text-lg font-black tabular-nums ${activeSessions.length > 0 ? 'text-[#059669]' : 'text-[#0F172A]'}`}>
                {activeSessions.length}
              </p>
              <p className="text-[10px] text-[#64748B]">Active</p>
            </div>
            <div className="px-3 py-2.5 text-center">
              <p className={`text-lg font-black tabular-nums ${pendingCount > 0 ? 'text-amber-600' : 'text-[#0F172A]'}`}>
                {pendingCount}
              </p>
              <p className="text-[10px] text-[#64748B]">Pending</p>
            </div>
          </div>
        </div>

        {/* ═══ 2-COLUMN ACTION CARDS ═══ */}
        <div className="w-full grid grid-cols-2 gap-3 pb-2">
          <button
            onClick={() => router.push('/teacher/timetable')}
            className="flex flex-col items-center justify-center gap-1.5 bg-white border border-[#E2E8F0] rounded-xl py-5 active:bg-slate-50 transition-colors"
            style={{ minHeight: 72 }}
          >
            <Calendar size={22} className="text-[#1D4ED8]" />
            <span className="text-xs font-semibold text-[#0F172A]">Timetable</span>
          </button>
          <button
            onClick={() => router.push('/teacher/history')}
            className="relative flex flex-col items-center justify-center gap-1.5 bg-white border border-[#E2E8F0] rounded-xl py-5 active:bg-slate-50 transition-colors"
            style={{ minHeight: 72 }}
          >
            <ClockArrowDown size={22} className="text-[#64748B]" />
            <span className="text-xs font-semibold text-[#0F172A]">History</span>
            {todayCount > 0 && (
              <span className="absolute top-2 right-2 min-w-[18px] h-[18px] bg-[#1D4ED8] text-white text-[10px] font-bold rounded-full flex items-center justify-center px-1">
                {todayCount}
              </span>
            )}
          </button>
        </div>
      </main>
    </div>
  );
}
