import type { ActiveSession, CachedTimetableSlot } from '@/lib/db';

export const DEFAULT_SINGLE_PERIOD_DURATION_MINS = 40;

export function timeToMinutes(time: string): number {
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(time);
  if (!match) return Number.NaN;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return Number.NaN;
  return hours * 60 + minutes;
}

export function isTimeWithinRange(time: string, startTime: string, endTime: string): boolean {
  const currentMinutes = timeToMinutes(time);
  const startMinutes = timeToMinutes(startTime);
  const endMinutes = timeToMinutes(endTime);
  return Number.isFinite(currentMinutes) &&
    Number.isFinite(startMinutes) &&
    Number.isFinite(endMinutes) &&
    currentMinutes >= startMinutes &&
    currentMinutes < endMinutes;
}

export function timetableDurationMins(slot: CachedTimetableSlot, slots: CachedTimetableSlot[]): number | undefined {
  let endTime = slot.end_time;
  let nextPeriodNumber = slot.period_number + 1;

  while (true) {
    const previousEndTime = timeToMinutes(endTime);
    if (!Number.isFinite(previousEndTime)) return undefined;
    const nextSlot = slots.find(candidate =>
      candidate.teacher_id === slot.teacher_id &&
      candidate.day_of_week === slot.day_of_week &&
      candidate.period_number === nextPeriodNumber &&
      candidate.room_code === slot.room_code &&
      candidate.subject === slot.subject &&
      timeToMinutes(candidate.start_time) === previousEndTime
    );
    if (!nextSlot) break;
    endTime = nextSlot.end_time;
    nextPeriodNumber += 1;
  }

  const startMinutes = timeToMinutes(slot.start_time);
  const endMinutes = timeToMinutes(endTime);
  if (!Number.isFinite(startMinutes) || !Number.isFinite(endMinutes)) return undefined;
  const duration = endMinutes - startMinutes;
  return duration > 0 ? duration : undefined;
}

export function activeSessionDurationMins(
  session: ActiveSession,
  slots: CachedTimetableSlot[]
): number | undefined {
  if (session.duration_mins && session.duration_mins > 0) return session.duration_mins;

  const checkIn = new Date(session.check_in_at);
  const dayOfWeek = checkIn.getDay();
  const checkInTime = checkIn.getHours() * 60 + checkIn.getMinutes();
  const slot = slots.find(candidate =>
    candidate.teacher_id === session.teacher_id &&
    candidate.day_of_week === dayOfWeek &&
    candidate.room_code === session.room_code &&
    checkInTime >= timeToMinutes(candidate.start_time) &&
    checkInTime < timeToMinutes(candidate.end_time)
  );

  return (slot && timetableDurationMins(slot, slots)) ?? DEFAULT_SINGLE_PERIOD_DURATION_MINS;
}
