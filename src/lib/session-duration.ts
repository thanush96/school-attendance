import type { ActiveSession, CachedTimetableSlot } from '@/lib/db';

export function timeToMinutes(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

export function timetableDurationMins(
  slot: CachedTimetableSlot,
  slots: CachedTimetableSlot[],
  includeNextPeriod = false
): number | undefined {
  let endTime = slot.end_time;
  if (includeNextPeriod) {
    const nextSlot = slots.find(candidate =>
      candidate.teacher_id === slot.teacher_id &&
      candidate.day_of_week === slot.day_of_week &&
      candidate.period_number === slot.period_number + 1 &&
      candidate.room_code === slot.room_code &&
      candidate.subject === slot.subject &&
      timeToMinutes(candidate.start_time) === timeToMinutes(slot.end_time)
    );
    if (nextSlot) endTime = nextSlot.end_time;
  }

  const duration = timeToMinutes(endTime) - timeToMinutes(slot.start_time);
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
    checkInTime <= timeToMinutes(candidate.end_time)
  );

  return slot ? timetableDurationMins(slot, slots, session.is_double) : undefined;
}
