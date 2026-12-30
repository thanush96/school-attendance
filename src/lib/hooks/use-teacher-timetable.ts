'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { db, type CachedPeriod, type CachedTimetableSlot } from '../db';
import { createClient } from '../supabase-client';
import {
  fetchTimetableFromSupabase,
  readCachedTimetable,
  writeCachedTimetable,
} from '../teacher-timetable-cache';

type RefreshNotice = 'updated' | 'up-to-date';

export function useTeacherTimetable() {
  const [teacherId, setTeacherId] = useState<string | null>(null);
  const [slots, setSlots] = useState<CachedTimetableSlot[]>([]);
  const [periods, setPeriods] = useState<CachedPeriod[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<RefreshNotice | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const cachedProfiles = await db.profiles.toArray();
        let currentTeacherId = cachedProfiles.find((profile) => profile.role === 'teacher')?.id;
        if (!currentTeacherId) {
          const { data, error: sessionError } = await createClient().auth.getSession();
          if (sessionError) throw sessionError;
          currentTeacherId = data.session?.user.id;
        }
        if (!currentTeacherId) throw new Error('Unable to identify the signed-in teacher.');
        if (!active) return;
        setTeacherId(currentTeacherId);

        const [cached, cachedPeriods] = await Promise.all([
          readCachedTimetable(currentTeacherId),
          db.periods.orderBy('period_number').toArray(),
        ]);
        if (!active) return;
        setSlots(cached?.slots ?? []);
        setPeriods(cachedPeriods);
        if (cached) return;
        if (!navigator.onLine) throw new Error('No cached timetable is available while offline.');

        setLoading(true);
        const [snapshot, periodResult] = await Promise.all([
          fetchTimetableFromSupabase(currentTeacherId),
          cachedPeriods.length === 0
            ? createClient().from('period_schedules').select('*').order('period_number')
            : Promise.resolve(null),
        ]);
        if (periodResult?.error) throw periodResult.error;
        if (periodResult?.data) {
          await db.periods.bulkPut(periodResult.data as CachedPeriod[]);
          if (active) setPeriods(periodResult.data as CachedPeriod[]);
        }
        await writeCachedTimetable(currentTeacherId, snapshot.slots, snapshot.versionTag);
        if (active) setSlots(snapshot.slots);
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : String(loadError));
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => () => {
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
  }, []);

  const refresh = useCallback(async () => {
    if (!teacherId || refreshing) return;
    setRefreshing(true);
    setError(null);
    setNotice(null);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);

    try {
      if (!navigator.onLine) throw new Error('Connect to the internet to refresh the timetable.');
      const latest = await fetchTimetableFromSupabase(teacherId);
      const cached = await readCachedTimetable(teacherId);
      const changed = cached?.versionTag !== latest.versionTag;
      if (changed) {
        await writeCachedTimetable(teacherId, latest.slots, latest.versionTag);
        setSlots(latest.slots);
      }
      setNotice(changed ? 'updated' : 'up-to-date');
      noticeTimer.current = setTimeout(() => setNotice(null), 2200);
    } catch (refreshError) {
      setError(refreshError instanceof Error ? refreshError.message : String(refreshError));
    } finally {
      setRefreshing(false);
    }
  }, [teacherId, refreshing]);

  return { slots, periods, loading, refreshing, error, notice, refresh };
}
