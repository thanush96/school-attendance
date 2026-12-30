import { isTimeWithinRange } from '@/lib/session-duration';

export function generateUUID(): string {
  return crypto.randomUUID();
}

export function formatTime(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  return d.toLocaleTimeString('en-LK', { hour: '2-digit', minute: '2-digit', hour12: true });
}

export function formatDate(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  return d.toLocaleDateString('en-LK', { year: 'numeric', month: 'short', day: 'numeric' });
}

export function getSchoolDateKey(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Colombo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const values = new Map(parts.map(part => [part.type, part.value]));
  return `${values.get('year')}-${values.get('month')}-${values.get('day')}`;
}

export function formatDuration(mins: number): string {
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

export function getCurrentPeriod(periods: { period_number: number; start_time: string; end_time: string; label: string }[]): {
  period_number: number;
  label: string;
} | null {
  const now = new Date();
  const currentTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  for (const p of periods) {
    if (isTimeWithinRange(currentTime, p.start_time, p.end_time)) {
      return { period_number: p.period_number, label: p.label };
    }
  }
  return null;
}

export function elapsedMinutes(checkInAt: string): number {
  return Math.floor((Date.now() - new Date(checkInAt).getTime()) / 60000);
}

export function cn(...classes: (string | boolean | undefined | null)[]): string {
  return classes.filter(Boolean).join(' ');
}

export const SCHOOL_DOMAIN = process.env.NEXT_PUBLIC_SCHOOL_DOMAIN || 'school.local';

export function usernameToEmail(username: string): string {
  return `${username}@${SCHOOL_DOMAIN}`;
}
