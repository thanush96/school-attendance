'use client';

import { useRef, useState } from 'react';
import type { CachedTimetableSlot } from '@/lib/db';
import { useTeacherTimetable } from '@/lib/hooks/use-teacher-timetable';
import { Clock, MapPin, BookOpen, Check, RefreshCw, Loader2 } from 'lucide-react';
import { isTimeWithinRange, timeToMinutes } from '@/lib/session-duration';

const SHORT_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];

type SlotApproval = 'approved' | 'pending' | 'unassigned';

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

function getSlotApproval(slot: CachedTimetableSlot): SlotApproval {
  const record = slot as CachedTimetableSlot & Record<string, unknown>;
  const flags = [record.approved, record.is_approved, record.isApproved];

  for (const flag of flags) {
    if (typeof flag === 'boolean') return flag ? 'approved' : 'pending';
  }

  const statuses = [record.approval_status, record.approvalStatus, record.status];
  for (const status of statuses) {
    if (typeof status !== 'string') continue;
    const normalized = status.trim().toLowerCase();
    if (['pending', 'unapproved', 'rejected', 'draft'].includes(normalized)) return 'pending';
    if (['approved', 'assigned'].includes(normalized)) return 'approved';
    if (['unassigned', 'free'].includes(normalized)) return 'unassigned';
  }

  return getAssignedSubject(slot) ? 'approved' : 'unassigned';
}

function getAssignedSubject(slot: CachedTimetableSlot) {
  const record = slot as CachedTimetableSlot & Record<string, unknown>;
  const assignedSubject = record.assignedSubject ?? record.assigned_subject ?? slot.subject;
  return typeof assignedSubject === 'string' && assignedSubject.trim() ? assignedSubject.trim() : '';
}

function normalizeLabel(label: string) {
  return label.trim().toLowerCase().replace(/[\p{P}\p{S}\s]/gu, '');
}

function getGradeRoomLabel(slot: CachedTimetableSlot) {
  const gradeLabel = typeof slot.grade === 'number' ? `Grade ${slot.grade}` : '';
  const roomLabel = slot.classroom_display_name?.trim() || '';
  if (!gradeLabel) return roomLabel || slot.room_code;
  if (!roomLabel) return gradeLabel;

  const normalizedGrade = normalizeLabel(gradeLabel);
  const labels = [gradeLabel, ...roomLabel.split(/\s*[·•]\s*/)]
    .map(label => label.trim())
    .filter(Boolean);
  const uniqueLabels = labels.filter((label, index) =>
    labels.findIndex(candidate => normalizeLabel(candidate) === normalizeLabel(label)) === index
  );
  const hasGradeWithDetails = uniqueLabels.some(label => {
    const normalized = normalizeLabel(label);
    return normalized.length > normalizedGrade.length && normalized.startsWith(normalizedGrade);
  });
  return uniqueLabels
    .filter(label => !(hasGradeWithDetails && normalizeLabel(label) === normalizedGrade))
    .join(' · ');
}

export default function TeacherTimetablePage() {
  const { slots, periods, loading, refreshing, error, notice, refresh } = useTeacherTimetable();
  const touchStartY = useRef<number | null>(null);
  const [selectedDay, setSelectedDay] = useState(() => {
    const d = new Date().getDay();
    return d >= 1 && d <= 5 ? d : 1;
  });

  const handleTouchStart = (event: React.TouchEvent<HTMLElement>) => {
    const scrollTop = window.scrollY || document.documentElement.scrollTop;
    touchStartY.current = scrollTop === 0 && event.touches.length === 1
      ? event.touches[0].clientY
      : null;
  };

  const handleTouchEnd = (event: React.TouchEvent<HTMLElement>) => {
    const startY = touchStartY.current;
    touchStartY.current = null;
    if (startY !== null && event.changedTouches[0].clientY - startY >= 72) {
      void refresh();
    }
  };

  const todayDay = new Date().getDay();
  const isToday = selectedDay === todayDay;

  const daySlots = slots
    .filter(s => s.day_of_week === selectedDay)
    .sort((a, b) => a.period_number - b.period_number);

  // Current time for highlighting
  const now = new Date();
  const currentTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  const currentSlot = isToday ? daySlots.find(s => isTimeWithinRange(currentTime, s.start_time, s.end_time)) : null;
  const currentTimeMinutes = timeToMinutes(currentTime);
  const nextSlot = isToday ? daySlots.find(s => timeToMinutes(s.start_time) > currentTimeMinutes) : null;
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

  const getDurationMinutes = (start: string, end: string) => {
    const parseTime = (time: string) => {
      if (!/^\d{1,2}:\d{2}(?::\d{2})?$/.test(time)) return null;
      const [hour, minute] = time.split(':').map(Number);
      if (hour > 23 || minute > 59) return null;
      return hour * 60 + minute;
    };
    const startMinutes = parseTime(start);
    const endMinutes = parseTime(end);
    if (startMinutes === null || endMinutes === null) return null;
    const duration = (endMinutes - startMinutes + 1440) % 1440;
    return duration > 0 ? duration : null;
  };

  const formatPeriodTime = (start: string, end: string) => {
    if (!start || !end) return '';
    const duration = getDurationMinutes(start, end);
    return `${formatTime(start)} - ${formatTime(end)}${duration ? ` · ${duration} min` : ''}`;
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

      <main
        className="teacher-theme-page mx-auto max-w-lg space-y-4 p-4 text-white"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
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

        <div className="flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-[10px] text-slate-400" aria-label="Timetable legend">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-[3px] rounded-full bg-emerald-400" />
              Approved
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-amber-300" />
              Pending / Unassigned
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-slate-600" />
              Free / Break
            </span>
          </div>
          <button
            type="button"
            onClick={() => void refresh()}
            disabled={loading || refreshing}
            aria-label="Refresh timetable"
            aria-busy={refreshing}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-medium text-slate-400 transition-colors hover:bg-slate-700/60 hover:text-slate-200 disabled:opacity-50"
          >
            <RefreshCw size={12} className={refreshing ? 'animate-spin' : ''} />
            Refresh
          </button>
        </div>

        {/* Chronological schedule list */}
        <div className="space-y-1.5">
          {loading ? (
            <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-700/70 bg-[#151F30] py-8 text-sm text-slate-400" role="status">
              <Loader2 size={18} className="animate-spin text-blue-300" />
              Loading timetable...
            </div>
          ) : error ? (
            <div className="rounded-xl border border-amber-300/25 bg-amber-400/[0.06] px-3 py-3 text-sm text-amber-100" role="alert">
              {error}
              {!slots.length && (
                <button type="button" onClick={() => void refresh()} className="ml-2 underline underline-offset-2">
                  Try again
                </button>
              )}
            </div>
          ) : SCHEDULE_ORDER.map((row) => {
            if (row.type === 'break') {
              const isCurrent = isBreakCurrent(row.start_time, row.end_time);
              const duration = getDurationMinutes(row.start_time, row.end_time);
              return (
                <div
                  key={`break-${row.label}`}
                  className={`flex items-center gap-3 px-3 py-2 rounded-lg opacity-75 ${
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
                    <p className="text-[10px] text-slate-500">
                      {formatTimeShort(row.start_time)} - {formatTimeShort(row.end_time)}
                      {duration ? ` · ${duration} min` : ''}
                    </p>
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
            const approval = slot ? getSlotApproval(slot) : 'unassigned';

            if (!slot) {
              // Free period
              const duration = getDurationMinutes(startTime, endTime);
              return (
                <div
                  key={`period-${row.period_number}`}
                  className="flex items-center gap-2.5 rounded-xl border border-slate-700/70 bg-[#151F30] px-3 py-1.5 opacity-75"
                >
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-xs font-bold text-slate-500">
                    {row.period_number}
                  </div>
                  <div className="flex min-w-0 flex-1 items-baseline gap-2">
                    <p className="shrink-0 text-xs italic text-slate-400">Free period</p>
                    {startTime && (
                      <p className="truncate text-[10px] text-slate-500">
                        {formatTimeShort(startTime)} - {formatTimeShort(endTime)}
                        {duration ? ` · ${duration} min` : ''}
                      </p>
                    )}
                  </div>
                </div>
              );
            }

            const isApproved = approval === 'approved';
            return (
              <div
                key={`period-${row.period_number}`}
                className={`flex items-center gap-2.5 rounded-xl border border-l-4 px-3 py-2 ${
                  isApproved
                    ? 'border-emerald-300/30 border-l-emerald-400 bg-emerald-400/[0.08]'
                    : 'border-amber-300/30 border-l-amber-300 bg-amber-400/[0.06]'
                } ${isCurrent ? 'ring-1 ring-blue-400/50' : ''}`}
              >
                <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${
                  isApproved
                    ? 'bg-emerald-400/20 text-emerald-100'
                    : approval === 'pending'
                      ? 'bg-amber-300/15 text-amber-100'
                      : 'bg-slate-800 text-slate-400'
                }`}>
                  {row.period_number}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-slate-100">{getAssignedSubject(slot) || 'Unassigned period'}</p>
                  <p className={`text-xs font-medium ${isApproved ? 'text-emerald-100/90' : 'text-slate-400'}`}>
                    {getGradeRoomLabel(slot)}
                  </p>
                  <p className="text-[10px] text-slate-400">{formatPeriodTime(slot.start_time || startTime, slot.end_time || endTime)}</p>
                </div>
                <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-[10px] font-semibold ${
                  isApproved
                    ? 'bg-emerald-300/15 text-emerald-200'
                    : 'bg-amber-300/15 text-amber-200'
                }`}>
                  {isApproved && <Check size={12} aria-hidden="true" />}
                  {isApproved ? 'Approved' : approval === 'pending' ? 'Pending' : 'Unassigned'}
                </span>
              </div>
            );
          })}
        </div>
        {notice && (
          <div className="fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-full border border-slate-600/70 bg-slate-900/95 px-3 py-1.5 text-xs text-slate-100 shadow-lg" role="status" aria-live="polite">
            {notice === 'updated' ? 'Timetable updated' : 'Up to date'}
          </div>
        )}
      </main>
    </div>
  );
}
