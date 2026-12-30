'use client';

import { db, type CachedTimetableSlot } from './db';
import { createClient } from './supabase-client';

export interface TimetableSnapshot {
  slots: CachedTimetableSlot[];
  versionTag: string;
}

const memoryCache = new Map<string, TimetableSnapshot>();
const inFlightFetches = new Map<string, Promise<TimetableSnapshot>>();

export function mapTimetableSlots(rows: unknown[]): CachedTimetableSlot[] {
  return rows.map((value) => {
    const row = value as Record<string, unknown>;
    const classroomsValue = row.classrooms;
    const classroom = (Array.isArray(classroomsValue) ? classroomsValue[0] : classroomsValue) as
      | Record<string, unknown>
      | null
      | undefined;

    return {
      id: row.id as string,
      day_of_week: row.day_of_week as number,
      period_number: row.period_number as number,
      start_time: row.start_time as string,
      end_time: row.end_time as string,
      room_code: row.room_code as string,
      teacher_id: row.teacher_id as string,
      subject: row.subject as string,
      classroom_display_name: typeof classroom?.display_name === 'string' ? classroom.display_name : undefined,
      grade: typeof classroom?.grade === 'number' ? classroom.grade : undefined,
      approved: typeof row.approved === 'boolean' ? row.approved : undefined,
      is_approved: typeof row.is_approved === 'boolean' ? row.is_approved : undefined,
      isApproved: typeof row.isApproved === 'boolean' ? row.isApproved : undefined,
      approval_status: typeof row.approval_status === 'string' ? row.approval_status : undefined,
      approvalStatus: typeof row.approvalStatus === 'string' ? row.approvalStatus : undefined,
      status: typeof row.status === 'string' ? row.status : undefined,
      assigned_subject: typeof row.assigned_subject === 'string' ? row.assigned_subject : undefined,
      assignedSubject: typeof row.assignedSubject === 'string' ? row.assignedSubject : undefined,
      created_at: typeof row.created_at === 'string' ? row.created_at : undefined,
      updated_at: typeof row.updated_at === 'string' ? row.updated_at : undefined,
    };
  });
}

export function getTimetableVersionTag(slots: CachedTimetableSlot[]): string {
  const sortedSlots = [...slots].sort((a, b) => a.id.localeCompare(b.id));
  const maxUpdatedAt = sortedSlots.reduce((latest, slot) => {
    const timestamp = slot.updated_at || slot.created_at || '';
    return timestamp > latest ? timestamp : latest;
  }, '');
  const content = JSON.stringify(sortedSlots);
  let hash = 2166136261;
  for (let index = 0; index < content.length; index++) {
    hash ^= content.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `${maxUpdatedAt || 'no-timestamp'}:${slots.length}:${(hash >>> 0).toString(16)}`;
}

export async function readCachedTimetable(teacherId: string): Promise<TimetableSnapshot | null> {
  const inMemory = memoryCache.get(teacherId);
  if (inMemory) return inMemory;

  const [metadata, slots] = await Promise.all([
    db.timetableCache.get(teacherId),
    db.timetableSlots.where('teacher_id').equals(teacherId).toArray(),
  ]);
  if (!metadata && slots.length === 0) return null;

  const snapshot = {
    slots,
    versionTag: metadata?.version_tag ?? getTimetableVersionTag(slots),
  };
  if (!metadata) {
    await db.timetableCache.put({
      teacher_id: teacherId,
      version_tag: snapshot.versionTag,
      cached_at: new Date().toISOString(),
    });
  }
  memoryCache.set(teacherId, snapshot);
  return snapshot;
}

export async function writeCachedTimetable(
  teacherId: string,
  slots: CachedTimetableSlot[],
  versionTag = getTimetableVersionTag(slots),
): Promise<TimetableSnapshot> {
  const snapshot = { slots, versionTag };
  await db.transaction('rw', db.timetableSlots, db.timetableCache, async () => {
    await db.timetableSlots.where('teacher_id').equals(teacherId).delete();
    if (slots.length > 0) await db.timetableSlots.bulkPut(slots);
    await db.timetableCache.put({
      teacher_id: teacherId,
      version_tag: versionTag,
      cached_at: new Date().toISOString(),
    });
  });
  memoryCache.set(teacherId, snapshot);
  return snapshot;
}

export function fetchTimetableFromSupabase(teacherId: string): Promise<TimetableSnapshot> {
  const pending = inFlightFetches.get(teacherId);
  if (pending) return pending;

  const request = (async () => {
    const { data, error } = await createClient()
      .from('timetable_slots')
      .select('*, classrooms(display_name, grade)')
      .eq('teacher_id', teacherId)
      .order('day_of_week')
      .order('period_number');
    if (error) throw error;

    const slots = mapTimetableSlots(data ?? []);
    return { slots, versionTag: getTimetableVersionTag(slots) };
  })();
  inFlightFetches.set(teacherId, request);

  return request.finally(() => {
    if (inFlightFetches.get(teacherId) === request) inFlightFetches.delete(teacherId);
  });
}
