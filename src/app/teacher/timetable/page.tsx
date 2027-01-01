'use client';

import { useEffect, useRef, useState } from 'react';
import type { CachedTimetableSlot, SyncQueueItem, ActiveSession } from '@/lib/db';
import { db } from '@/lib/db';
import { useTeacherTimetable } from '@/lib/hooks/use-teacher-timetable';
import { useProfile } from '@/lib/hooks/use-profile';
import { Clock, MapPin, BookOpen, Check, RefreshCw, Loader2, CircleDot, Minus } from 'lucide-react';
import { isTimeWithinRange, timeToMinutes } from '@/lib/session-duration';
import { getSchoolDateKey } from '@/lib/utils';

const SHORT_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];

type AttendanceStatus = 'attended' | 'in_progress' | 'not_attended' | 'scheduled';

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

/** Derive attendance status for a timetable slot from local Dexie data */
function getSlotAttendanceStatus(
  slot: CachedTimetableSlot,
  todayKey: string,
  selectedDay: number,
  todayDay: number,
  currentTimeMinutes: number,
  syncItems: SyncQueueItem[],
  activeSessions: ActiveSession[],
): AttendanceStatus {
  // Only derive attendance for today
  if (selectedDay !== todayDay) return 'scheduled';

  // Find matching attendance record by room_code + today's date
  const matchingRecord = syncItems.find(item =>
    item.room_code === slot.room_code &&
    getSchoolDateKey(new Date(item.check_in_at)) === todayKey
  );

  // Check active sessions for this room
  const activeInRoom = activeSessions.find(s => s.room_code === slot.room_code);

  if (matchingRecord) {
    if (matchingRecord.status === 'completed' && matchingRecord.check_out_at) {
      return 'attended';
    }
    if (matchingRecord.status === 'active') {
      return 'in_progress';
    }
  }

  if (activeInRoom) {
    return 'in_progress';
  }

  // For past periods (end_time has passed), mark as not attended
  const endMinutes = timeToMinutes(slot.end_time);
  if (!isNaN(endMinutes) && currentTimeMinutes > endMinutes) {
    return 'not_attended';
  }

  return 'scheduled';
}

export default function TeacherTimetablePage() {
  const { slots, periods, loading, refreshing, error, notice, refresh } = useTeacherTimetable();
  const { profile } = useProfile();
  const touchStartY = useRef<number | null>(null);
  const [selectedDay, setSelectedDay] = useState(() => {
    const d = new Date().getDay();
    return d >= 1 && d <= 5 ? d : 1;
  });

  // Attendance data from Dexie — reactive via polling
  const [syncItems, setSyncItems] = useState<SyncQueueItem[]>([]);
  const [activeSessions, setActiveSessions] = useState<ActiveSession[]>([]);

  useEffect(() => {
    if (!profile) return;
    const loadAttendance = async () => {
      const [queue, sessions] = await Promise.all([
        db.syncQueue.toArray(),
        db.activeSessions.toArray(),
      ]);
      setSyncItems(queue.filter(i => i.teacher_id === profile.id));
      setActiveSessions(sessions.filter(s => s.teacher_id === profile.id));
    };
    loadAttendance();
    // Poll every 3s to pick up check-in/check-out changes instantly
    const interval = setInterval(loadAttendance, 3000);
    // Also listen to custom event dispatched after check-in/check-out
    const onAttendanceChange = () => void loadAttendance();
    window.addEventListener('attendance-changed', onAttendanceChange);
    return () => {
      clearInterval(interval);
      window.removeEventListener('attendance-changed', onAttendanceChange);
    };
  }, [profile]);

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
  const todayKey = getSchoolDateKey(new Date());

  const daySlots = slots
    .filter(s => s.day_of_week === selectedDay)
    .sort((a, b) => a.period_number - b.period_number);

  // Current time for highlighting
  const now = new Date();
  const currentTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const currentTimeMinutes = timeToMinutes(currentTime);

  const currentSlot = isToday ? daySlots.find(s => isTimeWithinRange(currentTime, s.start_time, s.end_time)) : null;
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

  const isBreakCurrent = (start: string, end: string) => {
    if (!isToday) return false;
    return currentTime >= start && currentTime < end;
  };

  const getSlotForPeriod = (periodNum: number) => daySlots.find(s => s.period_number === periodNum);

  // Status badge config
  const statusConfig: Record<AttendanceStatus, { label: string; bg: string; text: string; borderL: string; cardBg: string; periodBg: string; periodText: string; roomText: string; icon?: React.ReactNode }> = {
    attended: {
      label: 'Attended',
      bg: 'bg-emerald-100', text: 'text-emerald-700',
      borderL: 'border-emerald-500', cardBg: 'bg-emerald-50',
      periodBg: 'bg-emerald-100', periodText: 'text-emerald-700',
      roomText: 'text-emerald-700',
      icon: <Check size={12} aria-hidden="true" />,
    },
    in_progress: {
      label: 'In Progress',
      bg: 'bg-blue-100', text: 'text-blue-700',
      borderL: 'border-blue-500', cardBg: 'bg-blue-50',
      periodBg: 'bg-blue-100', periodText: 'text-blue-700',
      roomText: 'text-blue-700',
      icon: <CircleDot size={12} aria-hidden="true" />,
    },
    not_attended: {
      label: 'Not Attended',
      bg: 'bg-red-100', text: 'text-red-700',
      borderL: 'border-red-400', cardBg: 'bg-red-50',
      periodBg: 'bg-red-100', periodText: 'text-red-700',
      roomText: 'text-slate-500',
      icon: <Minus size={12} aria-hidden="true" />,
    },
    scheduled: {
      label: 'Scheduled',
      bg: 'bg-slate-100', text: 'text-slate-600',
      borderL: 'border-slate-300', cardBg: 'bg-white',
      periodBg: 'bg-slate-100', periodText: 'text-slate-600',
      roomText: 'text-slate-500',
    },
  };

  return (
    <div>
      <header className="border-b border-slate-200 bg-white px-4 py-3">
        <h1 className="font-bold text-lg text-slate-900">My Timetable</h1>
      </header>

      <main
        className="mx-auto max-w-lg space-y-4 p-4 text-slate-900"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        {/* Up Next / Current Period highlight */}
        {highlightSlot && isToday && (
          <div className={`rounded-2xl border p-4 ${currentSlot ? 'border-blue-300 bg-blue-50 text-slate-900' : 'border-amber-200 bg-amber-50 text-slate-900'}`}>
            <div className="flex items-center gap-1.5 mb-1.5">
              <Clock size={14} className={currentSlot ? 'text-blue-600' : 'text-amber-600'} />
              <span className={`text-xs font-semibold uppercase tracking-wider ${currentSlot ? 'text-blue-600' : 'text-amber-600'}`}>
                {currentSlot ? 'Now Teaching' : 'Up Next'}
              </span>
            </div>
            <p className="text-lg font-bold">{highlightSlot.subject}</p>
            <div className="flex items-center gap-3 mt-1.5 text-sm text-slate-700">
              <span className="flex items-center gap-1">
                <MapPin size={13} />
                {highlightSlot.classroom_display_name || highlightSlot.room_code}
              </span>
              <span className="flex items-center gap-1">
                <BookOpen size={13} />
                Period {highlightSlot.period_number}
              </span>
            </div>
            <p className={`text-xs mt-1 ${currentSlot ? 'text-blue-600' : 'text-amber-600'}`}>
              {formatTime(highlightSlot.start_time)} - {formatTime(highlightSlot.end_time)}
            </p>
            {!currentSlot && (
              <p className="mt-2 text-xs text-amber-600 italic">Scan classroom QR to check in</p>
            )}
          </div>
        )}

        {/* Day Switcher */}
        <div className="flex gap-1 rounded-xl border border-slate-200 bg-white p-1">
          {SHORT_DAYS.map((day, i) => {
            const dayNum = i + 1;
            const active = selectedDay === dayNum;
            const hasSlots = slots.some(s => s.day_of_week === dayNum);
            return (
              <button
                key={day}
                onClick={() => setSelectedDay(dayNum)}
                className={`flex-1 py-2 rounded-lg text-xs font-medium transition-colors relative ${
                  active ? 'bg-blue-500 text-white' : 'text-slate-500 hover:bg-slate-100'
                } ${dayNum === todayDay && !active ? 'text-blue-600 font-bold' : ''}`}
              >
                {day}
                {hasSlots && !active && <span className="absolute top-1 right-1 w-1.5 h-1.5 bg-blue-500 rounded-full" />}
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-[10px] text-slate-500" aria-label="Timetable legend">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-[3px] rounded-full bg-emerald-500" />
              Attended
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-[3px] rounded-full bg-blue-500" />
              In Progress
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-[3px] rounded-full bg-red-400" />
              Not Attended
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-slate-300" />
              Scheduled
            </span>
          </div>
          <button
            type="button"
            onClick={() => void refresh()}
            disabled={loading || refreshing}
            aria-label="Refresh timetable"
            aria-busy={refreshing}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
          >
            <RefreshCw size={12} className={refreshing ? 'animate-spin' : ''} />
            Refresh
          </button>
        </div>

        {/* Chronological schedule list */}
        <div className="space-y-1.5">
          {loading ? (
            <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white py-8 text-sm text-slate-500" role="status">
              <Loader2 size={18} className="animate-spin text-blue-500" />
              Loading timetable...
            </div>
          ) : error ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-800" role="alert">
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
                      ? 'bg-amber-50 border border-amber-200'
                      : 'bg-white border border-slate-200'
                  }`}
                >
                  <div className={`w-10 h-8 rounded flex items-center justify-center text-[10px] font-bold uppercase ${
                    isCurrent ? 'bg-amber-100 text-amber-600' : 'bg-slate-100 text-slate-500'
                  }`}>
                    {row.label === 'INTERVAL' ? 'INT' : row.label.substring(0, 3).toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-xs text-slate-600">{row.label}</p>
                    <p className="text-[10px] text-slate-400">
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

            if (!slot) {
              // Free period
              const duration = getDurationMinutes(startTime, endTime);
              return (
                <div
                  key={`period-${row.period_number}`}
                  className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 opacity-75"
                >
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-xs font-bold text-slate-400">
                    {row.period_number}
                  </div>
                  <div className="flex min-w-0 flex-1 items-baseline gap-2">
                    <p className="shrink-0 text-xs italic text-slate-400">Free period</p>
                    {startTime && (
                      <p className="truncate text-[10px] text-slate-400">
                        {formatTimeShort(startTime)} - {formatTimeShort(endTime)}
                        {duration ? ` · ${duration} min` : ''}
                      </p>
                    )}
                  </div>
                </div>
              );
            }

            const status = getSlotAttendanceStatus(
              slot, todayKey, selectedDay, todayDay, currentTimeMinutes,
              syncItems, activeSessions,
            );
            const cfg = statusConfig[status];

            return (
              <div
                key={`period-${row.period_number}`}
                className={`flex items-center gap-2.5 rounded-xl border border-l-4 px-3 py-2 border-slate-200 ${cfg.borderL} ${cfg.cardBg} ${isCurrent ? 'ring-1 ring-blue-400' : ''}`}
              >
                <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${cfg.periodBg} ${cfg.periodText}`}>
                  {row.period_number}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-slate-800">{getAssignedSubject(slot) || 'Unassigned period'}</p>
                  <p className={`text-xs font-medium ${cfg.roomText}`}>
                    {getGradeRoomLabel(slot)}
                  </p>
                  <p className="text-[10px] text-slate-500">{formatPeriodTime(slot.start_time || startTime, slot.end_time || endTime)}</p>
                </div>
                <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-[10px] font-semibold ${cfg.bg} ${cfg.text}`}>
                  {cfg.icon}
                  {cfg.label}
                </span>
              </div>
            );
          })}
        </div>
        {notice && (
          <div className="fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 shadow-lg" role="status" aria-live="polite">
            {notice === 'updated' ? 'Timetable updated' : 'Up to date'}
          </div>
        )}
      </main>
    </div>
  );
}
