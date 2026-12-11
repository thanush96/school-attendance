'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { db, type CachedTimetableSlot, type CachedPeriod } from '@/lib/db';
import { useProfile } from '@/lib/hooks/use-profile';
import { Clock, MapPin, BookOpen, ChevronRight } from 'lucide-react';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const SHORT_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];

export default function TeacherTimetablePage() {
  const { profile } = useProfile();
  const router = useRouter();
  const [slots, setSlots] = useState<CachedTimetableSlot[]>([]);
  const [periods, setPeriods] = useState<CachedPeriod[]>([]);
  const [selectedDay, setSelectedDay] = useState(() => {
    const d = new Date().getDay(); // 0=Sun, 1=Mon...
    return d >= 1 && d <= 5 ? d : 1;
  });

  useEffect(() => {
    async function load() {
      const s = await db.timetableSlots.toArray();
      setSlots(s);
      const p = await db.periods.orderBy('period_number').toArray();
      setPeriods(p);
    }
    load();
  }, []);

  const todayDay = new Date().getDay(); // 1-5 for Mon-Fri
  const isToday = selectedDay === todayDay;

  const daySlots = slots
    .filter(s => s.day_of_week === selectedDay)
    .sort((a, b) => a.period_number - b.period_number);

  // Find current/next period
  const now = new Date();
  const currentTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  const currentSlot = isToday ? daySlots.find(s => currentTime >= s.start_time && currentTime <= s.end_time) : null;
  const nextSlot = isToday ? daySlots.find(s => s.start_time > currentTime) : null;
  const highlightSlot = currentSlot || nextSlot;

  const getPeriodLabel = (num: number) => {
    const p = periods.find(p => p.period_number === num);
    return p ? p.label : `Period ${num}`;
  };

  const formatPeriodTime = (start: string, end: string) => {
    const fmt = (t: string) => {
      const [h, m] = t.split(':').map(Number);
      const ampm = h >= 12 ? 'PM' : 'AM';
      return `${h > 12 ? h - 12 : h}:${String(m).padStart(2, '0')} ${ampm}`;
    };
    return `${fmt(start)} - ${fmt(end)}`;
  };

  return (
    <div>
      <header className="bg-white border-b border-slate-200 px-4 py-3">
        <h1 className="font-bold text-lg text-slate-900">My Timetable</h1>
      </header>

      <main className="p-4 max-w-lg mx-auto space-y-4">
        {/* Up Next / Current Period highlight */}
        {highlightSlot && isToday && (
          <div className={`rounded-2xl p-4 ${currentSlot ? 'bg-blue-600 text-white' : 'bg-amber-50 border border-amber-200 text-slate-900'}`}>
            <div className="flex items-center gap-1.5 mb-1.5">
              <Clock size={14} className={currentSlot ? 'text-blue-200' : 'text-amber-600'} />
              <span className={`text-xs font-semibold uppercase tracking-wider ${currentSlot ? 'text-blue-200' : 'text-amber-600'}`}>
                {currentSlot ? 'Now Teaching' : 'Up Next'}
              </span>
            </div>
            <p className="text-lg font-bold">{highlightSlot.subject}</p>
            <div className="flex items-center gap-3 mt-1.5 text-sm">
              <span className="flex items-center gap-1">
                <MapPin size={13} />
                {highlightSlot.classroom_display_name || highlightSlot.room_code}
              </span>
              <span className="flex items-center gap-1">
                <BookOpen size={13} />
                {getPeriodLabel(highlightSlot.period_number)}
              </span>
            </div>
            <p className={`text-xs mt-1 ${currentSlot ? 'text-blue-200' : 'text-amber-600'}`}>
              {formatPeriodTime(highlightSlot.start_time, highlightSlot.end_time)}
            </p>
            {!currentSlot && (
              <button
                onClick={() => router.push(`/scan?room=${highlightSlot.room_code}`)}
                className="mt-3 w-full py-2 bg-blue-600 text-white rounded-xl text-sm font-semibold"
              >
                Quick Check-In
              </button>
            )}
          </div>
        )}

        {/* Day Switcher */}
        <div className="flex gap-1 bg-white rounded-xl p-1 border border-slate-200">
          {SHORT_DAYS.map((day, i) => {
            const dayNum = i + 1;
            const active = selectedDay === dayNum;
            const hasSlots = slots.some(s => s.day_of_week === dayNum);
            return (
              <button
                key={day}
                onClick={() => setSelectedDay(dayNum)}
                className={`flex-1 py-2 rounded-lg text-xs font-medium transition-colors relative ${
                  active ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-50'
                } ${dayNum === todayDay && !active ? 'text-blue-600 font-bold' : ''}`}
              >
                {day}
                {hasSlots && !active && <span className="absolute top-1 right-1 w-1.5 h-1.5 bg-blue-400 rounded-full" />}
              </button>
            );
          })}
        </div>

        {/* Period list */}
        <div className="space-y-2">
          {daySlots.length === 0 ? (
            <div className="text-center py-12 text-slate-400">
              <Calendar size={32} className="mx-auto mb-2 text-slate-300" />
              <p className="text-sm">No classes on {DAYS[selectedDay - 1]}</p>
            </div>
          ) : daySlots.map((slot) => {
            const isCurrent = currentSlot?.id === slot.id;
            return (
              <button
                key={slot.id}
                onClick={() => router.push(`/scan?room=${slot.room_code}`)}
                className={`w-full flex items-center gap-3 p-3 rounded-xl text-left transition-colors ${
                  isCurrent
                    ? 'bg-blue-50 border-2 border-blue-500'
                    : 'bg-white border border-slate-200 active:bg-slate-50'
                }`}
              >
                <div className={`w-10 h-10 rounded-lg flex items-center justify-center text-sm font-bold ${
                  isCurrent ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'
                }`}>
                  P{slot.period_number}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-slate-900 text-sm">{slot.subject}</p>
                  <p className="text-xs text-slate-500">{slot.classroom_display_name || slot.room_code}</p>
                  <p className="text-xs text-slate-400">{formatPeriodTime(slot.start_time, slot.end_time)}</p>
                </div>
                <ChevronRight size={16} className="text-slate-300" />
              </button>
            );
          })}
        </div>
      </main>
    </div>
  );
}

function Calendar({ size, className }: { size: number; className?: string }) {
  return <div className={className} style={{ width: size, height: size }} />;
}
