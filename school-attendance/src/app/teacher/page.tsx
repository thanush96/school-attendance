'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { db, type ActiveSession } from '@/lib/db';
import { useProfile } from '@/lib/hooks/use-profile';
import { SyncStatusPill } from '@/components/SyncStatusPill';
import { QRScanner } from '@/components/QRScanner';
import { startAutoSync } from '@/lib/sync-engine';
import { elapsedMinutes, formatTime } from '@/lib/utils';
import { LogOut, User, ChevronRight } from 'lucide-react';

export default function TeacherHomePage() {
  const { profile, loading } = useProfile();
  const [activeSessions, setActiveSessions] = useState<ActiveSession[]>([]);
  const [, setTick] = useState(0);
  const router = useRouter();

  useEffect(() => { startAutoSync(); }, []);

  useEffect(() => {
    const loadSessions = async () => {
      const all = await db.activeSessions.toArray();
      // Only show sessions belonging to the current teacher
      const mine = profile ? all.filter(s => !s.teacher_id || s.teacher_id === profile.id) : all;
      setActiveSessions(mine);
    };
    loadSessions();
    const interval = setInterval(() => {
      loadSessions();
      setTick(t => t + 1);
    }, 5000);
    return () => clearInterval(interval);
  }, [profile]);

  const handleScan = (roomCode: string) => {
    const activeSession = activeSessions.find(s => s.room_code === roomCode);
    if (activeSession) {
      router.push(`/scan?room=${roomCode}&action=checkout&session=${activeSession.id}`);
    } else {
      router.push(`/scan?room=${roomCode}`);
    }
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
      await db.profiles.clear();
      await db.authSession.clear();
      await db.activeSessions.clear();
      router.push('/login');
    } catch {
      router.push('/login');
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="animate-pulse text-slate-400">Loading...</div>
      </div>
    );
  }

  return (
    <div>
      {/* Enhanced Header */}
      <header className="bg-white border-b border-slate-200">
        <div className="px-4 py-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 bg-blue-100 rounded-full flex items-center justify-center">
                <User size={22} className="text-blue-600" />
              </div>
              <div>
                <h1 className="font-bold text-slate-900">{profile?.title ? `${profile.title} ` : ''}{profile?.full_name}</h1>
                <p className="text-xs text-slate-500">Staff ID: {profile?.staff_id}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <SyncStatusPill />
              <button onClick={handleLogout} className="p-2 text-slate-400 hover:text-slate-600">
                <LogOut size={20} />
              </button>
            </div>
          </div>
        </div>

        {/* Subjects strip */}
        {profile && profile.subjects.length > 0 && (
          <div className="px-4 pb-3 flex gap-1.5 overflow-x-auto">
            {profile.subjects.map((s) => (
              <span key={s} className="px-3 py-1 bg-blue-50 border border-blue-200 rounded-full text-xs font-medium text-blue-700 whitespace-nowrap">{s}</span>
            ))}
          </div>
        )}
      </header>

      <main className="p-4 max-w-lg mx-auto space-y-4">
        {/* Active Session Card - pinned at top */}
        {activeSessions.map((session) => (
          <button
            key={session.id}
            onClick={() => router.push(`/scan?room=${session.room_code}&action=checkout&session=${session.id}`)}
            className="w-full bg-gradient-to-r from-green-500 to-emerald-600 text-white rounded-2xl p-4 text-left active:scale-[0.98] transition-transform shadow-lg shadow-green-200"
          >
            <div className="flex items-center justify-between">
              <div className="flex-1">
                <div className="flex items-center gap-2 mb-1">
                  <span className="w-2 h-2 bg-white rounded-full animate-pulse" />
                  <span className="text-xs font-medium text-green-100 uppercase tracking-wider">Active Session</span>
                </div>
                <p className="text-lg font-bold">{session.display_name}</p>
                <div className="flex items-center gap-2 mt-1.5">
                  <span className="text-xs bg-white/20 px-2 py-0.5 rounded-full">{session.subject}</span>
                  {session.period_type === 'relief' && (
                    <span className="text-xs bg-amber-400/30 px-2 py-0.5 rounded-full">Relief</span>
                  )}
                  {session.is_double && (
                    <span className="text-xs bg-purple-400/30 px-2 py-0.5 rounded-full">Double</span>
                  )}
                </div>
              </div>
              <div className="text-right ml-3">
                <p className="text-3xl font-black">{elapsedMinutes(session.check_in_at)}</p>
                <p className="text-xs text-green-100">min</p>
                <p className="text-[10px] text-green-200 mt-0.5">since {formatTime(session.check_in_at)}</p>
              </div>
              <ChevronRight size={20} className="ml-2 text-green-200" />
            </div>
            <p className="text-xs text-green-100 mt-2">Tap to check out & add lesson note</p>
          </button>
        ))}

        {/* QR Scanner */}
        <QRScanner onScan={handleScan} />
      </main>
    </div>
  );
}
