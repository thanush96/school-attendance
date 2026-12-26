'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ScanLine, Calendar, ClockArrowDown } from 'lucide-react';

const tabs = [
  { href: '/teacher', label: 'Scan', icon: ScanLine, exact: true },
  { href: '/teacher/timetable', label: 'Timetable', icon: Calendar },
  { href: '/teacher/history', label: 'History', icon: ClockArrowDown },
];

export default function TeacherLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isHome = pathname === '/teacher';

  return (
    <div className={`min-h-screen bg-[#F8FAFC] ${isHome ? '' : 'pb-14'}`}>
      {children}
      {!isHome && (
        <nav className="fixed left-0 right-0 bg-white border-t border-[#E2E8F0] z-40 safe-area-bottom" style={{ bottom: '10px' }}>
          <div className="flex max-w-lg mx-auto">
            {tabs.map(({ href, label, icon: Icon, exact }) => {
              const active = exact ? pathname === href : pathname.startsWith(href);
              return (
                <Link
                  key={href}
                  href={href}
                  className={`flex-1 flex flex-col items-center py-2 text-[10px] font-medium tracking-wide transition-colors ${
                    active ? 'text-[#1D4ED8]' : 'text-[#94A3B8]'
                  }`}
                >
                  <Icon size={20} strokeWidth={active ? 2.5 : 1.5} />
                  <span className="mt-0.5 uppercase">{label}</span>
                </Link>
              );
            })}
          </div>
        </nav>
      )}
    </div>
  );
}
