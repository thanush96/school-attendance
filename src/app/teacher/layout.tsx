'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Home, ScanLine, CalendarDays, History, UserRound } from 'lucide-react';

const tabs = [
  { href: '/teacher', label: 'Home', icon: Home, exact: true },
  { href: '/teacher/timetable', label: 'Timetable', icon: CalendarDays },
  { href: '/teacher', label: 'Scan', icon: ScanLine },
  { href: '/teacher/history', label: 'History', icon: History },
];

export default function TeacherLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const isHome = pathname === '/teacher';
  const teacherPage = pathname.startsWith('/teacher');

  return (
    <div className={`min-h-screen ${isHome ? 'bg-[#0B1220]' : 'bg-[#F8FAFC]'} ${teacherPage ? 'pb-20' : ''}`}>
      {children}
      {teacherPage && (
        <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-700/70 bg-[#101827]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl">
          <div className="mx-auto flex max-w-lg">
            {[...tabs, { href: '/teacher/profile', label: 'Profile', icon: UserRound }].map(({ href, label, icon: Icon, exact }) => {
              const active = label === 'Scan' ? false : exact ? pathname === href : pathname.startsWith(href);
              const available = label !== 'Profile';
              if (!available) {
                return (
                  <span
                    key={label}
                    aria-disabled="true"
                    title="Profile view coming soon"
                    className="flex flex-1 flex-col items-center py-2 text-[10px] font-medium text-slate-500"
                  >
                    <Icon size={20} strokeWidth={1.6} />
                    <span className="mt-1">{label}</span>
                  </span>
                );
              }
              return (
                <Link
                  key={href}
                  href={href}
                  onClick={label === 'Scan' ? (event) => {
                    event.preventDefault();
                    if (pathname === '/teacher') {
                      window.dispatchEvent(new Event('teacher-scan-request'));
                    } else {
                      window.sessionStorage.setItem('teacher-scan-request', '1');
                      router.push('/teacher');
                    }
                  } : undefined}
                  className={`flex flex-1 flex-col items-center py-2 text-[10px] font-medium transition-colors ${
                    active ? 'text-[#59A4FF]' : 'text-slate-400'
                  }`}
                >
                  <Icon size={20} strokeWidth={active ? 2.4 : 1.6} />
                  <span className="mt-1">{label}</span>
                </Link>
              );
            })}
          </div>
        </nav>
      )}
    </div>
  );
}
