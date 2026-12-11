'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Camera, Calendar, Clock } from 'lucide-react';

const tabs = [
  { href: '/teacher', label: 'Scan', icon: Camera, exact: true },
  { href: '/teacher/timetable', label: 'Timetable', icon: Calendar },
  { href: '/teacher/history', label: 'History', icon: Clock },
];

export default function TeacherLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  return (
    <div className="min-h-screen bg-slate-50 pb-16">
      {children}
      {/* Bottom Navigation */}
      <nav className="fixed bottom-0 left-0 right-0 bg-white border-t border-slate-200 z-40 safe-area-bottom">
        <div className="flex max-w-lg mx-auto">
          {tabs.map(({ href, label, icon: Icon, exact }) => {
            const active = exact ? pathname === href : pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                className={`flex-1 flex flex-col items-center py-2.5 text-xs transition-colors ${
                  active ? 'text-blue-600 font-semibold' : 'text-slate-400'
                }`}
              >
                <Icon size={22} strokeWidth={active ? 2.5 : 1.5} />
                <span className="mt-0.5">{label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
