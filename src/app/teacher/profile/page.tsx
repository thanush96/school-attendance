'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { BookOpen, ChevronRight, Fingerprint, KeyRound, LogOut, UserRound, Wifi, WifiOff } from 'lucide-react';
import { db } from '@/lib/db';
import { useProfile } from '@/lib/hooks/use-profile';
import { useOnlineStatus } from '@/lib/hooks/use-online-status';
import { useSyncStatus } from '@/lib/hooks/use-sync-status';

export default function TeacherProfilePage() {
  const { profile } = useProfile();
  const isOnline = useOnlineStatus();
  const { pendingCount } = useSyncStatus();
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const router = useRouter();

  const initials = (profile?.full_name || 'Teacher')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(part => part[0].toUpperCase())
    .join('');

  const handleLogout = async () => {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
      await db.profiles.clear();
      await db.authSession.clear();
      await db.activeSessions.clear();
    } catch (error) {
      console.error('Error signing out:', error);
    } finally {
      router.push('/login');
    }
  };

  return (
    <div className="min-h-screen text-slate-900">
      <header className="border-b border-slate-200 bg-white px-5 pb-5 pt-4">
        <div className="mx-auto max-w-lg">
          <div className="flex items-center justify-between">
            <h1 className="text-lg font-semibold text-slate-900">Profile</h1>
          </div>
          <div className="mt-5 flex items-center gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full border border-blue-200 bg-gradient-to-br from-blue-100 to-cyan-50 text-xl font-bold text-blue-600">
              {initials || <UserRound size={25} />}
            </div>
            <div className="min-w-0">
              <p className="truncate text-lg font-semibold text-slate-900">
                {[profile?.title, profile?.full_name].filter(Boolean).join(' ') || 'Teacher'}
              </p>
              <p className="mt-0.5 truncate text-sm text-slate-500">{profile?.username || 'School account'}</p>
              <span className="mt-2 inline-flex rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-medium capitalize text-blue-700">
                {profile?.role || 'Teacher'}
              </span>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto flex max-w-lg flex-col gap-4 px-4 py-4">
        <section className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Fingerprint ID</p>
              <p className="mt-1 truncate text-base font-semibold tabular-nums text-slate-800">FP #{profile?.staff_id || '—'}</p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-500" aria-hidden="true">
              <Fingerprint size={19} />
            </div>
          </div>
          <div className="mt-4 border-t border-slate-200 pt-4">
            <div className="mb-2 flex items-center gap-2 text-sm font-medium text-slate-700">
              <BookOpen size={16} className="text-blue-500" />
              Subjects
            </div>
            {profile?.subjects?.length ? (
              <div className="flex flex-wrap gap-2">
                {profile.subjects.map(subject => (
                  <span key={subject} className="rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-medium text-blue-700">
                    {subject}
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-sm text-slate-400">No subjects assigned</p>
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-4">
          <h2 className="text-sm font-semibold text-slate-800">Account status</h2>
          <div className="mt-3 flex items-center justify-between gap-3 text-sm">
            <span className="text-slate-500">Account</span>
            <span className={profile?.is_active ? 'text-emerald-600' : 'text-rose-600'}>
              {profile?.is_active ? 'Active' : 'Inactive'}
            </span>
          </div>
          <div className="mt-3 flex items-center justify-between gap-3 text-sm">
            <span className="text-slate-500">Connection</span>
            <span className={`flex items-center gap-1.5 ${isOnline ? 'text-emerald-600' : 'text-amber-600'}`}>
              {isOnline ? <Wifi size={14} /> : <WifiOff size={14} />}
              {isOnline ? (pendingCount ? `${pendingCount} pending sync` : 'Online · synced') : 'Offline · saved on device'}
            </span>
          </div>
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <button
            type="button"
            onClick={() => router.push('/change-password')}
            className="flex w-full items-center gap-3 px-4 py-4 text-left transition-colors hover:bg-slate-50"
          >
            <KeyRound size={18} className="text-blue-500" />
            <span className="flex-1 text-sm font-medium text-slate-700">Change password</span>
            <ChevronRight size={17} className="text-slate-400" />
          </button>
          <div className="mx-4 border-t border-slate-200" />
          <button
            type="button"
            onClick={handleLogout}
            disabled={isLoggingOut}
            className="flex w-full items-center gap-3 px-4 py-4 text-left text-rose-600 transition-colors hover:bg-rose-50 disabled:opacity-50"
          >
            <LogOut size={18} className={isLoggingOut ? 'animate-spin' : ''} />
            <span className="flex-1 text-sm font-medium">{isLoggingOut ? 'Signing out…' : 'Sign out'}</span>
            <ChevronRight size={17} className="text-rose-400" />
          </button>
        </section>
      </main>
    </div>
  );
}
