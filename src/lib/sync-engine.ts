'use client';

import { db, type ActiveSession } from './db';
import { createClient } from './supabase-client';
import { activeSessionDurationMins } from './session-duration';
import { fetchTimetableFromSupabase, writeCachedTimetable } from './teacher-timetable-cache';

let syncInProgress = false;

export async function syncQueue(): Promise<{ synced: number; failed: number }> {
  if (syncInProgress) return { synced: 0, failed: 0 };
  syncInProgress = true;

  try {
    const pending = await db.syncQueue.where('synced').equals(0).toArray();
    if (pending.length === 0) return { synced: 0, failed: 0 };

    const supabase = createClient();
    const changedTeachers = new Set<string>();
    let synced = 0;
    let failed = 0;

    for (const item of pending) {
      try {
        const { error } = await supabase.rpc('upsert_attendance', {
          p_id: item.id,
          p_teacher_id: item.teacher_id,
          p_room_code: item.room_code,
          p_subject: item.subject,
          p_period_type: item.period_type,
          p_check_in_at: item.check_in_at,
          p_check_out_at: item.check_out_at || null,
          p_duration_mins: item.duration_mins || null,
          p_lesson_note: item.lesson_note || null,
          p_status: item.status,
          p_mismatch_reason: item.mismatch_reason || null,
        });

        if (error) {
          console.error('Sync error for item', item.id, error);
          failed++;
        } else {
          await db.syncQueue.update(item.id, { synced: 1 });
          changedTeachers.add(item.teacher_id);
          synced++;
        }
      } catch {
        failed++;
      }
    }

    for (const teacherId of changedTeachers) {
      try {
        await reconcileTeacherActiveSessions(teacherId);
      } catch (error) {
        console.error('Unable to reconcile active sessions after sync:', error);
      }
    }

    return { synced, failed };
  } finally {
    syncInProgress = false;
  }
}

export function getPendingCount(): Promise<number> {
  return db.syncQueue.where('synced').equals(0).count();
}

export async function reconcileTeacherActiveSessions(teacherId: string): Promise<ActiveSession[]> {
  const { data: serverSessions, error } = await createClient()
    .from('attendance_logs')
    .select('id, teacher_id, room_code, subject, period_type, check_in_at, check_out_at, duration_mins, status, classrooms(display_name)')
    .eq('teacher_id', teacherId)
    .eq('status', 'active')
    .is('check_out_at', null)
    .order('check_in_at', { ascending: false });
  if (error) throw error;

  const [localSessions, queueItems, cachedSlots, classrooms] = await Promise.all([
    db.activeSessions.where('teacher_id').equals(teacherId).toArray(),
    db.syncQueue.toArray(),
    db.timetableSlots.toArray(),
    db.classrooms.toArray(),
  ]);
  const pendingItems = queueItems.filter(item => item.teacher_id === teacherId && item.synced === 0);
  const pendingCheckouts = new Set(
    pendingItems.filter(item => item.type === 'checkout').map(item => item.id)
  );
  const nextSessions = new Map<string, ActiveSession>();

  for (const log of serverSessions ?? []) {
    if (!pendingCheckouts.has(log.id) && !log.check_out_at && log.status === 'active') {
      const classroomValue = log.classrooms as unknown;
      const classroom = (Array.isArray(classroomValue) ? classroomValue[0] : classroomValue) as
        | Record<string, unknown>
        | null
        | undefined;
      const activeSession: ActiveSession = {
        id: log.id,
        teacher_id: log.teacher_id,
        room_code: log.room_code,
        display_name: typeof classroom?.display_name === 'string' ? classroom.display_name : log.room_code,
        subject: log.subject,
        period_type: log.period_type as ActiveSession['period_type'],
        check_in_at: log.check_in_at,
        is_double: log.period_type === 'double_period',
        duration_mins: typeof log.duration_mins === 'number' ? log.duration_mins : undefined,
      };
      nextSessions.set(log.id, {
        ...activeSession,
        duration_mins: activeSessionDurationMins(activeSession, cachedSlots),
      });
    }
  }

  for (const item of pendingItems) {
    if (item.type !== 'checkin' || item.status !== 'active' || pendingCheckouts.has(item.id) || nextSessions.has(item.id)) {
      continue;
    }
    const localSession = localSessions.find(session => session.id === item.id);
    const room = classrooms.find(classroom => classroom.room_code === item.room_code);
    const activeSession: ActiveSession = localSession ?? {
      id: item.id,
      teacher_id: item.teacher_id,
      room_code: item.room_code,
      display_name: room?.display_name || item.room_code,
      subject: item.subject,
      period_type: item.period_type,
      check_in_at: item.check_in_at,
      is_double: item.period_type === 'double_period',
      duration_mins: item.duration_mins,
    };
    nextSessions.set(item.id, {
      ...activeSession,
      duration_mins: activeSessionDurationMins(activeSession, cachedSlots),
    });
  }

  const reconciledSessions = [...nextSessions.values()];
  await db.transaction('rw', db.activeSessions, async () => {
    await db.activeSessions.where('teacher_id').equals(teacherId).delete();
    if (reconciledSessions.length > 0) await db.activeSessions.bulkPut(reconciledSessions);
  });
  return reconciledSessions;
}

export async function cacheProfileAndClassrooms(accessToken?: string) {
  const supabase = createClient();

  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', (await supabase.auth.getUser()).data.user?.id ?? '')
    .single();

  if (profile) {
    await db.profiles.put(profile);
  }

  const { data: classrooms } = await supabase.from('classrooms').select('*');
  if (classrooms) {
    await db.classrooms.clear();
    await db.classrooms.bulkPut(classrooms);
  }

  const { data: periods } = await supabase.from('period_schedules').select('*').order('period_number');
  if (periods) {
    await db.periods.clear();
    await db.periods.bulkPut(periods);
  }

  const { data: subjects } = await supabase.from('subjects').select('id, name, code, section, grades').order('name');
  if (subjects) {
    await db.subjects.clear();
    await db.subjects.bulkPut(subjects);
  }

  // Cache timetable slots for the current teacher
  if (profile) {
    const timetable = await fetchTimetableFromSupabase(profile.id);
    await writeCachedTimetable(profile.id, timetable.slots, timetable.versionTag);

    await reconcileTeacherActiveSessions(profile.id);
  }
}

export function startAutoSync() {
  // Sync when coming online
  window.addEventListener('online', () => {
    syncQueue();
    cacheProfileAndClassrooms().catch(() => {});
  });

  // Sync when app becomes visible
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && navigator.onLine) {
      syncQueue();
    }
  });

  // Periodic sync every 30 seconds
  setInterval(() => {
    if (navigator.onLine) {
      syncQueue();
    }
  }, 30000);

  // Initial sync
  if (navigator.onLine) {
    syncQueue();
    cacheProfileAndClassrooms().catch(() => {});
  }
}
