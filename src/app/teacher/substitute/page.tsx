import Link from 'next/link';
import { ArrowLeft, UsersRound } from 'lucide-react';

export default function SubstitutePage() {
  return (
    <div className="min-h-screen text-white">
      <header className="border-b border-slate-700/70 bg-[#111A2A] px-4 py-3">
        <div className="mx-auto flex max-w-lg items-center gap-3">
          <Link href="/teacher" aria-label="Back to home" className="rounded-lg p-1 text-slate-300 hover:bg-slate-700/60">
            <ArrowLeft size={20} />
          </Link>
          <h1 className="text-lg font-semibold text-slate-50">Substitute</h1>
        </div>
      </header>
      <main className="mx-auto flex max-w-lg flex-col items-center px-5 py-20 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-500/10 text-blue-300">
          <UsersRound size={25} />
        </div>
        <h2 className="mt-4 text-base font-semibold text-slate-100">No substitute assignments yet</h2>
        <p className="mt-2 max-w-xs text-sm leading-6 text-slate-400">
          Substitute assignments are not available in the app yet. Your timetable and attendance tools are still available.
        </p>
        <Link href="/teacher/timetable" className="mt-5 rounded-xl border border-slate-600/80 bg-[#151F30] px-4 py-2.5 text-sm font-medium text-slate-200 hover:bg-[#1A2639]">
          View timetable
        </Link>
      </main>
    </div>
  );
}
