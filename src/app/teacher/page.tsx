'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import {
  CalendarDays,
  ChevronRight,
  FileText,
  History,
  LogOut,
  QrCode,
  AlertTriangle,
  UsersRound,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { db, type ActiveSession, type CachedTimetableSlot } from '@/lib/db';
import { useProfile } from '@/lib/hooks/use-profile';
import { QRScanner } from '@/components/QRScanner';
import { reconcileTeacherActiveSessions, startAutoSync } from '@/lib/sync-engine';
import { useOnlineStatus } from '@/lib/hooks/use-online-status';
import { formatTime, getSchoolDateKey } from '@/lib/utils';
import { activeSessionDurationMins, isTimeWithinRange, timeToMinutes } from '@/lib/session-duration';
import { TeacherThemeToggle } from '@/components/TeacherThemeProvider';

interface ScannedRoomDecision {
  roomCode: string;
  roomName: string;
  currentSession: ActiveSession;
  elapsedMins: number;
  remainingMins: number | null;
  targetSlot: CachedTimetableSlot | null;
  targetOccupiedByOtherTeacher: boolean;
  occupancyAvailable: boolean;
}

export default function TeacherHomePage() {
  const { profile, loading } = useProfile();
  const [activeSessions, setActiveSessions] = useState<ActiveSession[]>([]);
  const [todayCount, setTodayCount] = useState(0);
  const [nextSlot, setNextSlot] = useState<CachedTimetableSlot | null>(null);
  const [currentSlot, setCurrentSlot] = useState<CachedTimetableSlot | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [pendingCount, setPendingCount] = useState(0);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [showLogoutConfirmation, setShowLogoutConfirmation] = useState(false);
  const [scanDecision, setScanDecision] = useState<ScannedRoomDecision | null>(null);
  const [targetConflictAcknowledged, setTargetConflictAcknowledged] = useState(false);
  const logoutDialogRef = useRef<HTMLDialogElement>(null);
  const scanTriggerRef = useRef<(() => void) | null>(null);
  const isOnline = useOnlineStatus();
  const router = useRouter();

  useEffect(() => { startAutoSync(); }, []);

  useEffect(() => {
    const dialog = logoutDialogRef.current;
    if (showLogoutConfirmation && dialog && !dialog.open) dialog.showModal();
  }, [showLogoutConfirmation]);

  useEffect(() => {
    const openScanner = () => scanTriggerRef.current?.();
    window.addEventListener('teacher-scan-request', openScanner);

    if (!loading && window.sessionStorage.getItem('teacher-scan-request') === '1') {
      window.sessionStorage.removeItem('teacher-scan-request');
      const timer = window.setTimeout(openScanner, 0);
      return () => {
        window.clearTimeout(timer);
        window.removeEventListener('teacher-scan-request', openScanner);
      };
    }

    return () => window.removeEventListener('teacher-scan-request', openScanner);
  }, [loading]);

  useEffect(() => {
    const load = async () => {
      if (profile && navigator.onLine) {
        try {
          await reconcileTeacherActiveSessions(profile.id);
        } catch (error) {
          console.warn('Unable to refresh active sessions:', error);
        }
      }

      const all = await db.activeSessions.toArray();
      const mine = profile ? all.filter(s => s.teacher_id === profile.id) : [];
      const timetable = await db.timetableSlots.toArray();
      const sessionsWithDuration = mine.map(session => ({
        ...session,
        duration_mins: activeSessionDurationMins(session, timetable),
      }));
      setActiveSessions(sessionsWithDuration);

      if (profile) {
        const todayKey = getSchoolDateKey(new Date());
        const queue = await db.syncQueue.toArray();
        const todayItems = queue.filter(i =>
          i.teacher_id === profile.id &&
          getSchoolDateKey(new Date(i.check_in_at)) === todayKey
        );
        setTodayCount(todayItems.length);
        setPendingCount(queue.filter(i => i.synced === 0).length);

        const dayOfWeek = new Date().getDay();
        if (dayOfWeek >= 1 && dayOfWeek <= 5) {
          const slots = await db.timetableSlots.where('day_of_week').equals(dayOfWeek).toArray();
          const mySlots = slots.filter(s => s.teacher_id === profile.id);
          const now = `${String(new Date().getHours()).padStart(2, '0')}:${String(new Date().getMinutes()).padStart(2, '0')}`;

          const cur = mySlots.find(s => isTimeWithinRange(now, s.start_time, s.end_time));
          setCurrentSlot(cur || null);

          const nowMinutes = timeToMinutes(now);
          const upcoming = mySlots
            .filter(s => timeToMinutes(s.start_time) > nowMinutes)
            .sort((a, b) => timeToMinutes(a.start_time) - timeToMinutes(b.start_time));
          setNextSlot(upcoming[0] || null);
        } else {
          setCurrentSlot(null);
          setNextSlot(null);
        }
      }
    };
    load();
    const interval = setInterval(load, 10000);
    return () => clearInterval(interval);
  }, [profile]);

  useEffect(() => {
    if (activeSessions.length === 0) return;
    const tick = () => {
      const session = activeSessions[0];
      if (session) setElapsedSec(Math.floor((Date.now() - new Date(session.check_in_at).getTime()) / 1000));
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [activeSessions]);

  const handleScan = async (roomCode: string) => {
    const currentSession = activeSessions[0];
    if (!currentSession) {
      router.push(`/scan?room=${encodeURIComponent(roomCode)}`);
      return;
    }

    const now = new Date();
    const nowTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const elapsedMins = Math.max(0, Math.floor((now.getTime() - new Date(currentSession.check_in_at).getTime()) / 60000));
    const durationMins = currentSession.duration_mins || null;
    let roomName = roomCode;
    let targetSlot: CachedTimetableSlot | null = null;
    let targetOccupiedByOtherTeacher = false;
    let occupancyAvailable = false;

    try {
      const [rooms, slots, roomSessions] = await Promise.all([
        db.classrooms.where('room_code').equals(roomCode).toArray(),
        db.timetableSlots.toArray(),
        db.activeSessions.where('room_code').equals(roomCode).toArray(),
      ]);
      roomName = rooms[0]?.display_name || roomCode;
      targetSlot = slots.find(slot =>
        slot.room_code === roomCode &&
        slot.day_of_week === now.getDay() &&
        isTimeWithinRange(nowTime, slot.start_time, slot.end_time)
      ) || null;
      const localConflict = roomSessions.find(session => session.teacher_id !== currentSession.teacher_id);
      if (localConflict) {
        targetOccupiedByOtherTeacher = true;
        occupancyAvailable = true;
      }
    } catch (error) {
      console.error('Unable to load cached switch details:', error);
    }

    if (roomCode !== currentSession.room_code && !targetOccupiedByOtherTeacher && isOnline) {
      try {
        const response = await fetch(`/api/attendance/room-conflict?room_code=${encodeURIComponent(roomCode)}`, {
          cache: 'no-store',
        });
        if (response.ok) {
          const result = await response.json() as { available?: boolean; conflict?: boolean };
          occupancyAvailable = result.available === true;
          targetOccupiedByOtherTeacher = occupancyAvailable && result.conflict === true;
        } else {
          console.warn('Room occupancy could not be verified:', response.status);
        }
      } catch (error) {
        console.warn('Room occupancy could not be verified:', error);
      }
    }

    setTargetConflictAcknowledged(false);
    setScanDecision({
      roomCode,
      roomName,
      currentSession,
      elapsedMins,
      remainingMins: durationMins === null ? null : Math.max(durationMins - elapsedMins, 0),
      targetSlot,
      targetOccupiedByOtherTeacher,
      occupancyAvailable,
    });
  };

  const closeScanDecision = () => {
    setScanDecision(null);
    setTargetConflictAcknowledged(false);
  };

  const checkOutSession = (session: ActiveSession) => {
    router.push(`/scan?room=${encodeURIComponent(session.room_code)}&action=checkout&session=${encodeURIComponent(session.id)}`);
  };

  const switchToScannedRoom = () => {
    if (!scanDecision || (scanDecision.targetOccupiedByOtherTeacher && !targetConflictAcknowledged)) return;
    const targetRoom = scanDecision.roomCode;
    closeScanDecision();
    router.push(`/scan?room=${encodeURIComponent(targetRoom)}&switch=1`);
  };

  const cancelScannedRoom = () => {
    closeScanDecision();
    window.setTimeout(() => scanTriggerRef.current?.(), 0);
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
      <div className="teacher-theme-page flex min-h-screen items-center justify-center bg-[#0B1220]">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-[#54A6FF] border-t-transparent" />
      </div>
    );
  }

  const activeSession = activeSessions[0] || null;
  const isActive = !!activeSession;
  const durationMins = activeSession?.duration_mins;
  const durationSec = durationMins ? durationMins * 60 : 0;
  const hasDuration = durationSec > 0;
  const remainingSec = Math.max(durationSec - elapsedSec, 0);
  const elapsedMins = Math.floor(elapsedSec / 60);
  const isOvertime = hasDuration && elapsedSec >= durationSec;
  const progress = hasDuration ? Math.max(1 - elapsedSec / durationSec, 0) : 0;
  const circumference = 2 * Math.PI * 96;
  const displaySlot = currentSlot || nextSlot;
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const timerText = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

  const fmtTime12 = (time: string) => {
    const [h, m] = time.split(':').map(Number);
    return `${h > 12 ? h - 12 : h || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
  };

  const statusHeading = activeSession
    ? `${isOvertime ? 'Needs checkout' : 'In class'} — ${activeSession.display_name}`
    : currentSlot
      ? `Current class — ${currentSlot.subject}`
      : displaySlot
        ? `Up next — ${displaySlot.subject}`
        : new Date().getDay() === 0 || new Date().getDay() === 6
          ? 'Weekend — No active classes today'
          : 'No upcoming class today';
  const statusDetail = activeSession
    ? `${activeSession.subject} · Started ${formatTime(activeSession.check_in_at)}`
    : displaySlot
      ? `${displaySlot.classroom_display_name || displaySlot.room_code} · ${fmtTime12(displaySlot.start_time)}`
      : 'Your schedule is up to date';

  return (
    <div className="teacher-theme-page min-h-screen bg-[#0B1220] text-white">
      <header className="border-b border-slate-700/70 bg-[#111A2A]">
        <div className="mx-auto max-w-lg space-y-3 px-5 pb-3 pt-4">
          <div className="flex items-center gap-3">
            <Image src="/school-logo.png" alt="School" width={48} height={48} className="h-12 w-12 shrink-0 rounded-full object-contain" />
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-[15px] font-semibold leading-5 text-slate-50">
                {[profile?.title, profile?.full_name].filter(Boolean).join(' ') || 'Teacher'}
              </h1>
              <p className="mt-0.5 text-sm text-slate-400">{greeting}</p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <TeacherThemeToggle />
              <span
                title={isOnline ? (pendingCount ? `${pendingCount} pending sync` : 'Online') : 'Offline'}
                aria-label={isOnline ? 'Online' : 'Offline'}
                className={`rounded-lg p-2 ${isOnline ? 'text-emerald-400' : 'text-slate-500'}`}
              >
                {isOnline ? <Wifi size={19} /> : <WifiOff size={19} />}
              </span>
              <button
                onClick={() => setShowLogoutConfirmation(true)}
                disabled={isLoggingOut}
                title={isLoggingOut ? 'Signing out' : 'Sign out'}
                aria-label={isLoggingOut ? 'Signing out' : 'Sign out'}
                className="rounded-lg p-2 text-rose-400 transition-colors hover:bg-rose-400/10 disabled:opacity-50"
              >
                <LogOut size={19} />
              </button>
            </div>
          </div>
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              {(profile?.subjects || []).map(subject => (
                <span key={subject} className="rounded-full border border-blue-400/15 bg-blue-500/10 px-3 py-1 text-xs font-medium text-blue-300">
                  {subject}
                </span>
              ))}
            </div>
            <span className="shrink-0 text-xs font-medium tabular-nums text-slate-400" aria-label={`Fingerprint ID ${profile?.staff_id}`}>
              FP #{profile?.staff_id}
            </span>
          </div>
        </div>
      </header>

      <dialog
        ref={logoutDialogRef}
        onClose={() => setShowLogoutConfirmation(false)}
        onClick={(event) => {
          if (event.target === event.currentTarget) logoutDialogRef.current?.close();
        }}
        aria-labelledby="logout-dialog-title"
        aria-describedby="logout-dialog-description"
        className="logout-dialog m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl border border-slate-700 bg-[#111A2A] text-white shadow-2xl backdrop:bg-black/70"
      >
        <h2 id="logout-dialog-title" className="text-lg font-semibold text-slate-50">Log out?</h2>
        <p id="logout-dialog-description" className="mt-2 text-sm text-slate-300">
          Are you sure you want to log out?
        </p>
        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            autoFocus
            onClick={() => logoutDialogRef.current?.close()}
            className="rounded-xl border border-slate-600 px-4 py-2.5 text-sm font-medium text-slate-200 transition-colors hover:bg-slate-700/50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              logoutDialogRef.current?.close();
              void handleLogout();
            }}
            disabled={isLoggingOut}
            className="rounded-xl bg-rose-500 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-rose-600 disabled:opacity-50"
          >
            {isLoggingOut ? 'Signing out…' : 'Log Out'}
          </button>
        </div>
      </dialog>

      <main className="mx-auto flex w-full max-w-lg flex-col gap-4 px-4 pb-8 pt-4">
        <section className="flex flex-col items-center py-1" aria-label={isOvertime ? 'Active session needs checkout' : 'Class session timer'}>
          <button
            type="button"
            onClick={() => activeSession ? checkOutSession(activeSession) : scanTriggerRef.current?.()}
            aria-label={isActive ? `Check out of ${activeSession?.display_name || 'current class'}` : 'Scan QR Code'}
            className="relative aspect-square w-[min(76vw,19rem)] rounded-full outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
          >
            <svg viewBox="0 0 220 220" className="h-full w-full -rotate-90 overflow-visible" aria-hidden="true">
              <defs>
                <linearGradient id="session-ring-gradient" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#2563EB" />
                  <stop offset="100%" stopColor="#22D3EE" />
                </linearGradient>
                <filter id="session-ring-glow" x="-60%" y="-60%" width="220%" height="220%">
                  <feGaussianBlur stdDeviation="3" result="blur" />
                  <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
                </filter>
              </defs>
              <circle cx="110" cy="110" r="96" fill="none" stroke="#283449" strokeWidth="12" />
              {Array.from({ length: 60 }, (_, index) => {
                const angle = (index * 6 * Math.PI) / 180;
                const major = index % 5 === 0;
                const start = major ? 82 : 86;
                const end = major ? 92 : 90;
                return (
                  <line
                    key={index}
                    x1={110 + Math.cos(angle) * start}
                    y1={110 + Math.sin(angle) * start}
                    x2={110 + Math.cos(angle) * end}
                    y2={110 + Math.sin(angle) * end}
                    stroke={major ? '#7C8BA3' : '#46546A'}
                    strokeWidth={major ? 1.8 : 1}
                    strokeLinecap="round"
                  />
                );
              })}
              {hasDuration && <circle
                cx="110" cy="110" r="96" fill="none" stroke="url(#session-ring-gradient)" strokeWidth="10"
                strokeLinecap="round" strokeDasharray={circumference}
                strokeDashoffset={circumference * (1 - progress)}
                filter="url(#session-ring-glow)"
                className="transition-[stroke-dashoffset] duration-1000 ease-linear"
              />}
            </svg>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-8 text-center">
              {isActive && activeSession ? (
                <>
                  <span className="mb-1.5 flex h-2.5 w-2.5">
                    <span className={`absolute h-2.5 w-2.5 animate-ping rounded-full opacity-60 ${isOvertime ? 'bg-amber-400' : 'bg-emerald-400'}`} />
                    <span className={`relative h-2.5 w-2.5 rounded-full ${isOvertime ? 'bg-amber-400' : 'bg-emerald-400'}`} />
                  </span>
                  <p className={`text-4xl font-semibold tabular-nums tracking-tight ${isOvertime ? 'text-amber-300' : 'text-white'}`}>
                    {hasDuration
                      ? (isOvertime ? `+${timerText(elapsedSec - durationSec)}` : timerText(remainingSec))
                      : timerText(elapsedSec)}
                  </p>
                  <p className={`mt-1 text-xs ${isOvertime ? 'font-semibold text-amber-300' : 'text-slate-400'}`}>
                    {hasDuration ? (isOvertime ? 'Needs checkout · overtime' : 'Active · in period') : 'Active · elapsed · no scheduled duration'}
                  </p>
                  <p className="mt-2 max-w-full truncate text-sm font-semibold text-slate-100">{activeSession.display_name}</p>
                  <div className="mt-1 flex items-center gap-1.5">
                    <span className="max-w-28 truncate rounded-full bg-blue-400/10 px-2 py-0.5 text-[10px] font-medium text-blue-300">{activeSession.subject}</span>
                    {activeSession.is_double && <span className="rounded-full bg-slate-700 px-2 py-0.5 text-[10px] text-slate-300">Double</span>}
                    {activeSession.period_type === 'relief' && <span className="rounded-full bg-amber-400/10 px-2 py-0.5 text-[10px] text-amber-300">Relief</span>}
                  </div>
                  <span className="mt-2 rounded-full bg-rose-500 px-3 py-1 text-[10px] font-bold uppercase tracking-wide text-white">
                    Check Out
                  </span>
                </>
              ) : (
                <>
                  <QrCode size={34} className="mb-3 text-blue-400" />
                  <p className="text-[17px] font-semibold tracking-tight text-slate-50">Scan QR Code</p>
                  <p className="mt-2 text-xs tabular-nums text-slate-400">0% · Not Started</p>
                </>
              )}
            </div>
          </button>
          {isActive && activeSession && (
            <button
              onClick={() => scanTriggerRef.current?.()}
              className="mt-2 rounded-full border border-slate-600 px-4 py-2 text-xs font-semibold text-slate-300 transition-colors hover:bg-slate-800"
            >
              Switch / Scan QR
            </button>
          )}
          {isActive && activeSession && (
            <p className="mt-1 text-[10px] tabular-nums text-slate-500">Since {formatTime(activeSession.check_in_at)} · {elapsedMins} min elapsed</p>
          )}
          <div className="mt-4 w-full">
            <QRScanner onScan={handleScan} triggerRef={scanTriggerRef} hideTrigger />
          </div>
        </section>

        {scanDecision && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
            <section
              role="dialog"
              aria-modal="true"
              aria-labelledby="scan-decision-title"
              className="w-full max-w-sm rounded-2xl border border-slate-700 bg-[#111A2A] p-5 text-white shadow-2xl"
            >
              <h2 id="scan-decision-title" className="text-lg font-semibold text-slate-50">
                {scanDecision.roomCode === scanDecision.currentSession.room_code
                  ? 'You are already in this class'
                  : 'Switch to the scanned class?'}
              </h2>
              <div className="mt-4 space-y-3 rounded-xl bg-[#151F30] p-3 text-sm">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Current class</p>
                  <p className="mt-1 font-semibold text-slate-100">{scanDecision.currentSession.display_name} · {scanDecision.currentSession.subject}</p>
                  <p className="mt-1 text-xs text-slate-400">
                    Elapsed {scanDecision.elapsedMins} min
                    {scanDecision.remainingMins === null ? '' : ` · ${scanDecision.remainingMins} min remaining`}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Scanned class</p>
                  <p className="mt-1 font-semibold text-slate-100">{scanDecision.roomName}</p>
                  <p className="text-xs text-slate-400">Room {scanDecision.roomCode}</p>
                  {scanDecision.targetSlot ? (
                    <p className="mt-1 text-xs text-emerald-300">Scheduled now: {scanDecision.targetSlot.subject}</p>
                  ) : scanDecision.roomCode !== scanDecision.currentSession.room_code ? (
                    <p className="mt-1 text-xs text-amber-300">
                      No matching schedule is cached. The switch can be recorded as Room Change / Correction.
                    </p>
                  ) : null}
                </div>
              </div>

              {scanDecision.roomCode !== scanDecision.currentSession.room_code && scanDecision.targetOccupiedByOtherTeacher && (
                <div className="mt-3 rounded-xl border border-amber-400/40 bg-amber-400/10 p-3 text-sm text-amber-200" role="alert">
                  <div className="flex items-start gap-2">
                    <AlertTriangle size={18} className="mt-0.5 shrink-0" />
                    <p>This room already has an active session from another teacher. Confirm below before overriding.</p>
                  </div>
                  <label className="mt-3 flex items-start gap-2 text-xs text-amber-100">
                    <input
                      type="checkbox"
                      checked={targetConflictAcknowledged}
                      onChange={(event) => setTargetConflictAcknowledged(event.target.checked)}
                      className="mt-0.5"
                    />
                    I understand and still want to switch to this room.
                  </label>
                </div>
              )}
              {scanDecision.roomCode !== scanDecision.currentSession.room_code &&
                !scanDecision.occupancyAvailable &&
                <p className="mt-3 text-xs text-slate-400">
                  Room occupancy could not be checked. You can still switch; review the schedule and reason before saving.
                </p>
              }

              <div className="mt-5 grid gap-2">
                {scanDecision.roomCode === scanDecision.currentSession.room_code ? (
                  <button
                    type="button"
                    onClick={() => checkOutSession(scanDecision.currentSession)}
                    className="w-full rounded-xl bg-rose-600 px-4 py-3 text-sm font-semibold text-white"
                  >
                    Check Out / End Class
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={switchToScannedRoom}
                    disabled={scanDecision.targetOccupiedByOtherTeacher && !targetConflictAcknowledged}
                    className="w-full rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Check Out &amp; Switch
                  </button>
                )}
                <button
                  type="button"
                  onClick={closeScanDecision}
                  className="w-full rounded-xl border border-slate-600 px-4 py-3 text-sm font-semibold text-slate-200"
                >
                  Keep Current Class
                </button>
                <button
                  type="button"
                  onClick={cancelScannedRoom}
                  className="w-full rounded-xl px-4 py-2 text-sm text-slate-400"
                >
                  Cancel
                </button>
              </div>
            </section>
          </div>
        )}

        <section className="flex items-center gap-3 rounded-2xl border border-amber-300/25 bg-amber-400/[0.08] px-4 py-3" aria-live="polite">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-300/10 text-amber-300">
            <CalendarDays size={20} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-slate-100">{statusHeading}</p>
            <p className="mt-0.5 truncate text-xs text-slate-400">{statusDetail}</p>
          </div>
          {displaySlot && (
            <button onClick={() => router.push('/teacher/timetable')} aria-label="Open timetable" className="shrink-0 text-slate-500">
              <ChevronRight size={19} />
            </button>
          )}
        </section>

        <section className="grid grid-cols-3 gap-2.5" aria-label="Today's attendance summary">
          <StatCard label="Periods" value={todayCount} icon={<CalendarDays size={14} />} />
          <StatCard label="Active" value={activeSessions.length} dot="bg-emerald-400" />
          <StatCard label="Pending" value={pendingCount} dot="bg-amber-400" />
        </section>

        <section className="grid grid-cols-2 gap-3">
          <ActionCard
            icon={<CalendarDays size={20} />}
            title="Timetable"
            subtitle="View full schedule"
            onClick={() => router.push('/teacher/timetable')}
          />
          <ActionCard
            icon={<History size={21} />}
            title="History"
            subtitle="Past sessions"
            onClick={() => router.push('/teacher/history')}
            badge={todayCount > 0 ? todayCount : undefined}
          />
        </section>

        <section className="rounded-2xl border border-slate-700/80 bg-[#151F30] p-4">
          <button
            onClick={() => router.push('/teacher/timetable')}
            className="flex w-full items-center gap-3 text-left"
          >
            <CalendarDays size={19} className="shrink-0 text-blue-400" />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-slate-100">Next Scheduled Class</span>
              <span className="mt-1 block truncate text-xs text-slate-400">
                {displaySlot
                  ? `${displaySlot.subject} · ${displaySlot.classroom_display_name || displaySlot.room_code} · ${fmtTime12(displaySlot.start_time)}`
                  : new Date().getDay() === 0 || new Date().getDay() === 6
                    ? 'Weekend — no classes scheduled'
                    : 'No upcoming class today'}
              </span>
            </span>
            <ChevronRight size={18} className="shrink-0 text-slate-500" />
          </button>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <QuickAction icon={<UsersRound size={15} />} label="Substitute" onClick={() => router.push('/teacher/substitute')} />
            <QuickAction icon={<FileText size={15} />} label="Class Logs" onClick={() => router.push('/teacher/history')} />
          </div>
        </section>
      </main>
    </div>
  );
}

function StatCard({ label, value, icon, dot }: { label: string; value: number; icon?: React.ReactNode; dot?: string }) {
  return (
    <div className="min-w-0 rounded-2xl border border-slate-700/80 bg-[#151F30] px-3 py-3">
      <p className="text-2xl font-semibold leading-7 tabular-nums text-white">{value}</p>
      <p className="mt-1.5 flex items-center gap-1.5 truncate text-xs text-slate-400">
        {dot ? <span className={`h-2 w-2 shrink-0 rounded-full ${dot}`} /> : icon}
        {label}
      </p>
    </div>
  );
}

function ActionCard({ icon, title, subtitle, onClick, badge }: {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  onClick: () => void;
  badge?: number;
}) {
  return (
    <button
      onClick={onClick}
      className="relative flex min-w-0 items-center gap-3 rounded-2xl border border-slate-700/80 bg-[#151F30] p-3.5 text-left transition-colors hover:bg-[#1A2639]"
    >
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-500/10 text-blue-400">{icon}</span>
      <span className="min-w-0">
        <span className="block truncate text-sm font-semibold text-slate-100">{title}</span>
        <span className="mt-0.5 block truncate text-xs text-slate-400">{subtitle}</span>
      </span>
      {badge !== undefined && (
        <span className="absolute right-2 top-2 flex h-5 min-w-5 items-center justify-center rounded-full bg-blue-500 px-1 text-[10px] font-bold text-white">
          {badge}
        </span>
      )}
    </button>
  );
}

function QuickAction({ icon, label, onClick }: { icon: React.ReactNode; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-w-0 items-center justify-center gap-1.5 rounded-xl border border-slate-600/80 bg-slate-800/80 px-2 py-2.5 text-[11px] font-medium text-slate-300 transition-colors hover:bg-slate-700/80"
    >
      <span className="shrink-0 text-blue-300">{icon}</span>
      <span className="truncate">{label}</span>
    </button>
  );
}
