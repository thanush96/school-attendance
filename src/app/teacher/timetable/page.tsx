'use client';

import { useEffect, useState } from 'react';
import { db, type CachedTimetableSlot, type CachedPeriod } from '@/lib/db';
import { useProfile } from '@/lib/hooks/use-profile';
import { cacheProfileAndClassrooms } from '@/lib/sync-engine';
import { Clock, MapPin, BookOpen } from 'lucide-react';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const SHORT_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];

// Chronological schedule order including breaks
type ScheduleRow =
  | { type: 'break'; label: string; start_time: string; end_time: string }
  | { type: 'period'; period_number: number };

const SCHEDULE_ORDER: ScheduleRow[] = [
  { type: 'break', label: 'Assembly', start_time: '07:30', end_time: '07:50' },
  { type: 'period', period_number: 1 },
  { type: 'break', label: 'Marking', start_time: '08:30', end_time: '08:35' },
  { type: 'period', period_number: 2 },
  { type: 'period', period_number: 3 },
  { type: 'period', period_number: 4 },
  { type: 'break', label: 'INTERVAL', start_time: '10:35', end_time: '10:50' },
  { type: 'period', period_number: 5 },
  { type: 'period', period_number: 6 },
  { type: 'period', period_number: 7 },
  { type: 'period', period_number: 8 },
];

export default function TeacherTimetablePage() {
  const { profile } = useProfile();
  const [slots, setSlots] = useState<CachedTimetableSlot[]>([]);
  const [periods, setPeriods] = useState<CachedPeriod[]>([]);
  const [selectedDay, setSelectedDay] = useState(() => {
    const d = new Date().getDay();
    return d >= 1 && d <= 5 ? d : 1;
  });

  useEffect(() => {
    async function load() {
      // Refresh cache from server first, then read from IndexedDB
      if (navigator.onLine) {
        await cacheProfileAndClassrooms().catch(() => {});
      }
      const s = await db.timetableSlots.toArray();
      setSlots(s);
      const p = await db.periods.orderBy('period_number').toArray();
      setPeriods(p);
    }
    load();
  }, []);

  const todayDay = new Date().getDay();
  const isToday = selectedDay === todayDay;

  const daySlots = slots
    .filter(s => s.day_of_week === selectedDay)
    .sort((a, b) => a.period_number - b.period_number);

  // Current time for highlighting
  const now = new Date();
  const currentTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  const currentSlot = isToday ? daySlots.find(s => currentTime >= s.start_time && currentTime <= s.end_time) : null;
  const nextSlot = isToday ? daySlots.find(s => s.start_time > currentTime) : null;
  const highlightSlot = currentSlot || nextSlot;

  const getPeriodInfo = (num: number) => {
    const p = periods.find(p => p.period_number === num && !p.is_break);
    return p ?? null;
  };

  const formatTime = (t: string) => {
    if (!t) return '';
    const [h, m] = t.split(':').map(Number);
    const ampm = h >= 12 ? 'PM' : 'AM';
    return `${h > 12 ? h - 12 : h}:${String(m).padStart(2, '0')} ${ampm}`;
  };

  const formatTimeShort = (t: string) => {
    if (!t) return '';
    const [h, m] = t.split(':').map(Number);
    return `${h > 12 ? h - 12 : h}:${String(m).padStart(2, '0')}`;
  };

  // Check if a break row is current
  const isBreakCurrent = (start: string, end: string) => {
    if (!isToday) return false;
    return currentTime >= start && currentTime < end;
  };

  // Find slot for a period number on selected day
  const getSlotForPeriod = (periodNum: number) => daySlots.find(s => s.period_number === periodNum);

  return (
    <div>
      <header className="border-b border-slate-700/70 bg-[#111A2A] px-4 py-3">
        <h1 className="font-bold text-lg text-slate-50">My Timetable</h1>
      </header>

      <main className="mx-auto max-w-lg space-y-4 p-4 text-white">
        {/* Up Next / Current Period highlight */}
        {highlightSlot && isToday && (
          <div className={`rounded-2xl border p-4 ${currentSlot ? 'border-blue-400/30 bg-blue-500/15 text-white' : 'border-amber-300/25 bg-amber-400/[0.08] text-slate-100'}`}>
            <div className="flex items-center gap-1.5 mb-1.5">
              <Clock size={14} className={currentSlot ? 'text-blue-300' : 'text-amber-300'} />
              <span className={`text-xs font-semibold uppercase tracking-wider ${currentSlot ? 'text-blue-300' : 'text-amber-300'}`}>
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
                Period {highlightSlot.period_number}
              </span>
            </div>
            <p className={`text-xs mt-1 ${currentSlot ? 'text-blue-300' : 'text-amber-300'}`}>
              {formatTime(highlightSlot.start_time)} - {formatTime(highlightSlot.end_time)}
            </p>
            {!currentSlot && (
              <p className="mt-2 text-xs text-amber-300 italic">Scan classroom QR to check in</p>
            )}
          </div>
        )}

        {/* Day Switcher */}
        <div className="flex gap-1 rounded-xl border border-slate-700/80 bg-[#151F30] p-1">
          {SHORT_DAYS.map((day, i) => {
            const dayNum = i + 1;
            const active = selectedDay === dayNum;
            const hasSlots = slots.some(s => s.day_of_week === dayNum);
            return (
              <button
                key={day}
                onClick={() => setSelectedDay(dayNum)}
                className={`flex-1 py-2 rounded-lg text-xs font-medium transition-colors relative ${
                  active ? 'bg-blue-500 text-white' : 'text-slate-400 hover:bg-slate-700/60'
                } ${dayNum === todayDay && !active ? 'text-blue-300 font-bold' : ''}`}
              >
                {day}
                {hasSlots && !active && <span className="absolute top-1 right-1 w-1.5 h-1.5 bg-blue-400 rounded-full" />}
              </button>
            );
          })}
        </div>

        {/* Chronological schedule list */}
        <div className="space-y-1.5">
          {SCHEDULE_ORDER.map((row) => {
            if (row.type === 'break') {
              const isCurrent = isBreakCurrent(row.start_time, row.end_time);
              return (
                <div
                  key={`break-${row.label}`}
                  className={`flex items-center gap-3 px-3 py-2 rounded-lg ${
                    isCurrent
                      ? 'bg-amber-400/[0.08] border border-amber-300/30'
                      : 'bg-[#151F30] border border-slate-700/70'
                  }`}
                >
                  <div className={`w-10 h-8 rounded flex items-center justify-center text-[10px] font-bold uppercase ${
                    isCurrent ? 'bg-amber-300/20 text-amber-300' : 'bg-slate-700 text-slate-400'
                  }`}>
                    {row.label === 'INTERVAL' ? 'INT' : row.label.substring(0, 3).toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-xs text-slate-300">{row.label}</p>
                    <p className="text-[10px] text-slate-500">{formatTimeShort(row.start_time)} - {formatTimeShort(row.end_time)}</p>
                  </div>
                </div>
              );
            }

            // Teaching period
            const periodInfo = getPeriodInfo(row.period_number);
            const slot = getSlotForPeriod(row.period_number);
            const isCurrent = currentSlot?.period_number === row.period_number;
            const startTime = periodInfo?.start_time || '';
            const endTime = periodInfo?.end_time || '';

            if (!slot) {
              // Free period
              return (
                <div
                  key={`period-${row.period_number}`}
                  className="flex items-center gap-3 rounded-lg border border-slate-700/70 bg-[#151F30] px-3 py-2.5"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-800 text-sm font-bold text-slate-500">
                    {row.period_number}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm italic text-slate-400">Free period</p>
                    {startTime && (
                      <p className="text-[10px] text-slate-500">{formatTimeShort(startTime)} - {formatTimeShort(endTime)}</p>
                    )}
                  </div>
                </div>
              );
            }

            return (
              <div
                key={`period-${row.period_number}`}
                className={`flex items-center gap-3 p-3 rounded-xl ${
                  isCurrent
                    ? 'bg-blue-500/10 border-2 border-blue-400'
                    : 'bg-[#151F30] border border-slate-700/80'
                }`}
              >
                <div className={`w-10 h-10 rounded-lg flex items-center justify-center text-sm font-bold ${
                  isCurrent ? 'bg-blue-500 text-white' : 'bg-slate-800 text-slate-300'
                }`}>
                  {row.period_number}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-slate-100">{slot.subject}</p>
                  <p className="text-xs text-slate-400">{slot.classroom_display_name || slot.room_code}</p>
                  <p className="text-xs text-slate-500">{formatTime(slot.start_time)} - {formatTime(slot.end_time)}</p>
                </div>
              </div>
            );
          })}
        </div>
      </main>
    </div>
  );
}
