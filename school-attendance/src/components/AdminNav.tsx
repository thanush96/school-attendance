'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { SyncStatusPill } from './SyncStatusPill';
import { Users, LayoutGrid, FileText, Radio, LogOut, GraduationCap, Calendar, BookOpen, ClipboardCheck } from 'lucide-react';
import { db } from '@/lib/db';

const navItems = [
  { href: '/admin/status', label: 'Live Status', shortLabel: 'Live', icon: Radio },
  { href: '/admin/users', label: 'User Management', shortLabel: 'Users', icon: Users },
  { href: '/admin/classrooms', label: 'Classrooms & QR', shortLabel: 'Rooms', icon: LayoutGrid },
  { href: '/admin/logs', label: 'Attendance Logs', shortLabel: 'Logs', icon: FileText },
  { href: '/admin/visits', label: 'Visit Logs', shortLabel: 'Visits', icon: ClipboardCheck },
  { href: '/admin/timetable', label: 'Timetable', shortLabel: 'Table', icon: Calendar },
  { href: '/admin/subjects', label: 'Subjects', shortLabel: 'Subjects', icon: BookOpen },
];

export function AdminNav() {
  const pathname = usePathname();
  const router = useRouter();

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    await db.profiles.clear();
    await db.authSession.clear();
    router.push('/login');
  };

  return (
    <>
      {/* Desktop sidebar - hidden on mobile */}
      <aside className="hidden lg:flex lg:flex-col lg:fixed lg:inset-y-0 lg:left-0 lg:w-60 bg-slate-900 text-white z-40 print:hidden">
        <div className="flex items-center gap-3 px-4 py-4 border-b border-slate-700">
          <img src="/school-logo.png" alt="School Logo" className="w-10 h-10 rounded-lg object-contain bg-white p-0.5" />
          <div className="min-w-0">
            <h1 className="font-bold text-xs leading-tight">BT/Palchenai TMV</h1>
            <p className="text-[10px] text-slate-400">Teacher Attendance</p>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1">
          {navItems.map(({ href, label, icon: Icon }) => {
            const active = pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors ${
                  active
                    ? 'bg-blue-600 text-white font-medium'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon size={18} />
                {label}
              </Link>
            );
          })}
        </nav>

        <div className="px-3 py-4 border-t border-slate-700">
          <div className="flex items-center justify-between px-3 mb-3">
            <SyncStatusPill />
          </div>
          <button
            onClick={handleLogout}
            className="flex items-center gap-3 w-full px-3 py-2.5 rounded-lg text-sm text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
          >
            <LogOut size={18} />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile top bar - hidden on desktop */}
      <header className="lg:hidden bg-white border-b border-slate-200 px-4 py-3 flex items-center justify-between print:hidden">
        <div className="flex items-center gap-2">
          <img src="/school-logo.png" alt="Logo" className="w-8 h-8 rounded-lg object-contain" />
          <h1 className="font-bold text-slate-900 text-sm">BT/Palchenai TMV</h1>
        </div>
        <div className="flex items-center gap-2">
          <SyncStatusPill />
          <button onClick={handleLogout} className="p-2 text-slate-400 hover:text-slate-600">
            <LogOut size={18} />
          </button>
        </div>
      </header>

      {/* Mobile bottom nav - hidden on desktop */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 bg-white border-t border-slate-200 z-40 print:hidden">
        <div className="flex">
          {navItems.map(({ href, shortLabel, icon: Icon }) => {
            const active = pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                className={`flex-1 flex flex-col items-center py-2 text-xs ${
                  active ? 'text-blue-600 font-semibold' : 'text-slate-500'
                }`}
              >
                <Icon size={20} />
                <span className="mt-0.5">{shortLabel}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}
