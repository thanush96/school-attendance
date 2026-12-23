'use client';

import { db } from './db';
import { createClient } from './supabase-client';

let syncInProgress = false;

export async function syncQueue(): Promise<{ synced: number; failed: number }> {
  if (syncInProgress) return { synced: 0, failed: 0 };
  syncInProgress = true;

  try {
    const pending = await db.syncQueue.where('synced').equals(0).toArray();
    if (pending.length === 0) return { synced: 0, failed: 0 };

    const supabase = createClient();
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
        });

        if (error) {
          console.error('Sync error for item', item.id, error);
          failed++;
        } else {
          await db.syncQueue.update(item.id, { synced: 1 });
          synced++;
        }
      } catch {
        failed++;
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
    const { data: slots } = await supabase
      .from('timetable_slots')
      .select('*, classrooms(display_name)')
      .eq('teacher_id', profile.id)
      .order('day_of_week')
      .order('period_number');
    if (slots) {
      await db.timetableSlots.clear();
      await db.timetableSlots.bulkPut(
        slots.map((s: Record<string, unknown>) => ({
          id: s.id as string,
          day_of_week: s.day_of_week as number,
          period_number: s.period_number as number,
          start_time: s.start_time as string,
          end_time: s.end_time as string,
          room_code: s.room_code as string,
          teacher_id: s.teacher_id as string,
          subject: s.subject as string,
          classroom_display_name: (s.classrooms as Record<string, string>)?.display_name,
        }))
      );
    }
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
