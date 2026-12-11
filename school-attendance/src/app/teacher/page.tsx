'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { db, type ActiveSession, type CachedTimetableSlot } from '@/lib/db';
import { useProfile } from '@/lib/hooks/use-profile';
import { SyncStatusPill } from '@/components/SyncStatusPill';
import { QRScanner } from '@/components/QRScanner';
import { startAutoSync } from '@/lib/sync-engine';
import { elapsedMinutes, formatTime } from '@/lib/utils';
import { LogOut, ArrowRight, Clock, BookOpen, Timer } from 'lucide-react';

export default function TeacherHomePage() {
  const { profile, loading } = useProfile();
  const [activeSessions, setActiveSessions] = useState<ActiveSession[]>([]);
  const [todayCount, setTodayCount] = useState(0);
  const [todayMins, setTodayMins] = useState(0);
  const [nextSlot, setNextSlot] = useState<CachedTimetableSlot | null>(null);
  const [, setTick] = useState(0);
  const router = useRouter();

  useEffect(() => { startAutoSync(); }, []);

  useEffect(() => {
    const load = async () => {
      const all = await db.activeSessions.toArray();
      const mine = profile ? all.filter(s => !s.teacher_id || s.teacher_id === profile.id) : all;
      setActiveSessions(mine);

      // Today's summary from sync queue
      if (profile) {
        const todayStr = new Date().toISOString().split('T')[0];
        const queue = await db.syncQueue.toArray();
        const todayItems = queue.filter(i => i.teacher_id === profile.id && i.check_in_at.startsWith(todayStr));
        setTodayCount(todayItems.length);
        setTodayMins(todayItems.reduce((sum, i) => sum + (i.duration_mins || 0), 0));

        // Next class from timetable
        const dayOfWeek = new Date().getDay();
        if (dayOfWeek >= 1 && dayOfWeek <= 5) {
          const slots = await db.timetableSlots.where('day_of_week').equals(dayOfWeek).toArray();
          const mySlots = slots.filter(s => s.teacher_id === profile.id);
          const now = `${String(new Date().getHours()).padStart(2, '0')}:${String(new Date().getMinutes()).padStart(2, '0')}`;
          const upcoming = mySlots.filter(s => s.start_time > now).sort((a, b) => a.start_time.localeCompare(b.start_time));
          setNextSlot(upcoming[0] || null);
        }
      }
    };
    load();
    const interval = setInterval(() => { load(); setTick(t => t + 1); }, 5000);
    return () => clearInterval(interval);
  }, [profile]);

  const handleScan = (roomCode: string) => {
    const s = activeSessions.find(s => s.room_code === roomCode);
    router.push(s ? `/scan?room=${roomCode}&action=checkout&session=${s.id}` : `/scan?room=${roomCode}`);
  };

  const handleLogout = async () => {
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

  const fmtTime = (t: string) => {
    const [h, m] = t.split(':').map(Number);
    return `${h > 12 ? h - 12 : h || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
  };

  return (
    <div>
      {/* Compact Header */}
      <header className="bg-white border-b border-[#E2E8F0]">
        <div className="px-4 py-5 flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <img src="/school-logo.png" alt="" className="w-8 h-8 rounded object-contain shrink-0" />
            <div className="min-w-0">
              <h1 className="font-bold text-[#0F172A] text-sm truncate">{profile?.title} {profile?.full_name}</h1>
              <p className="text-[10px] text-[#64748B] tabular-nums">FP #{profile?.staff_id}</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <SyncStatusPill />
            <button onClick={handleLogout} className="p-1.5 text-[#94A3B8] hover:text-[#64748B]">
              <LogOut size={16} />
            </button>
          </div>
        </div>
        {/* Subject pills */}
        {profile && profile.subjects.length > 0 && (
          <div className="px-4 pb-2 flex gap-1 overflow-x-auto">
            {profile.subjects.map(s => (
              <span key={s} className="px-2 py-0.5 bg-[#1D4ED8]/10 text-[#1D4ED8] rounded text-[10px] font-semibold whitespace-nowrap">{s}</span>
            ))}
          </div>
        )}
      </header>

      <main className="px-4 py-3 max-w-lg mx-auto space-y-2.5">
        {/* Active Session Card */}
        {activeSessions.map(session => (
          <button
            key={session.id}
            onClick={() => router.push(`/scan?room=${session.room_code}&action=checkout&session=${session.id}`)}
            className="w-full bg-[#059669] text-white rounded-xl p-3 text-left active:scale-[0.98] transition-transform"
          >
            <div className="flex items-center justify-between">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5 mb-0.5">
                  <span className="relative flex h-2 w-2"><span className="animate-ping absolute h-full w-full rounded-full bg-white opacity-75" /><span className="relative rounded-full h-2 w-2 bg-white" /></span>
                  <span className="text-[10px] font-semibold text-emerald-100 uppercase tracking-wider">Teaching Now</span>
                </div>
                <p className="font-bold text-sm">{session.display_name}</p>
                <div className="flex items-center gap-1.5 mt-1">
                  <span className="text-[10px] bg-white/20 px-1.5 py-0.5 rounded font-medium">{session.subject}</span>
                  {session.period_type === 'relief' && <span className="text-[10px] bg-amber-400/30 px-1.5 py-0.5 rounded">Relief</span>}
                  {session.is_double && <span className="text-[10px] bg-purple-400/30 px-1.5 py-0.5 rounded">Double</span>}
                </div>
              </div>
              <div className="text-right ml-3 shrink-0">
                <p className="text-2xl font-black tabular-nums">{elapsedMinutes(session.check_in_at)}</p>
                <p className="text-[10px] text-emerald-200 tabular-nums">min &middot; {formatTime(session.check_in_at)}</p>
              </div>
              <div className="ml-2 bg-white/20 rounded-lg p-1.5">
                <ArrowRight size={16} />
              </div>
            </div>
          </button>
        ))}

        {/* QR Scanner */}
        <QRScanner onScan={handleScan} />

        {/* Today's Summary Strip */}
        <div className="bg-white border border-[#E2E8F0] rounded-xl">
          <div className="px-3 py-2 border-b border-[#E2E8F0]">
            <p className="text-[10px] font-semibold text-[#64748B] uppercase tracking-wider">Today&apos;s Summary</p>
          </div>
          <div className="grid grid-cols-3 divide-x divide-[#E2E8F0]">
            <div className="px-3 py-2.5 text-center">
              <p className="text-lg font-black text-[#0F172A] tabular-nums">{todayCount}</p>
              <p className="text-[10px] text-[#64748B]">Periods</p>
            </div>
            <div className="px-3 py-2.5 text-center">
              <p className="text-lg font-black text-[#0F172A] tabular-nums">{todayMins}</p>
              <p className="text-[10px] text-[#64748B]">Minutes</p>
            </div>
            <div className="px-3 py-2.5 text-center">
              <p className="text-lg font-black text-[#059669] tabular-nums">{activeSessions.length}</p>
              <p className="text-[10px] text-[#64748B]">Active</p>
            </div>
          </div>
        </div>

        {/* Next Class Preview (read-only) */}
        {nextSlot && (
          <div className="w-full bg-white border border-[#E2E8F0] rounded-xl px-3 py-2.5 flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#1D4ED8]/10 flex items-center justify-center shrink-0">
              <Clock size={16} className="text-[#1D4ED8]" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-[10px] font-semibold text-[#1D4ED8] uppercase tracking-wider">Up Next</p>
              <p className="text-sm font-semibold text-[#0F172A] truncate">{nextSlot.subject} &middot; {nextSlot.classroom_display_name || nextSlot.room_code}</p>
              <p className="text-[10px] text-[#64748B] tabular-nums">P{nextSlot.period_number} &middot; {fmtTime(nextSlot.start_time)} – {fmtTime(nextSlot.end_time)}</p>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
