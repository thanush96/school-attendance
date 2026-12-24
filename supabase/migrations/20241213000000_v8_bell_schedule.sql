-- ============================================
-- Migration V8: Updated Bell Schedule
-- Adds is_break column, updates period times,
-- adds Assembly/Marking/Interval break rows,
-- and syncs existing timetable_slots times.
-- ============================================

-- 1. Add is_break column if not exists
ALTER TABLE period_schedules ADD COLUMN IF NOT EXISTS is_break BOOLEAN DEFAULT FALSE;

-- 2. Remove the CHECK constraint on period_number so we can use 0/-1/-2 for breaks
-- (safely drop if exists — constraint name may vary)
DO $$ BEGIN
  ALTER TABLE period_schedules DROP CONSTRAINT IF EXISTS period_schedules_period_number_check;
EXCEPTION WHEN undefined_object THEN NULL;
END $$;

-- 3. Upsert the 8 teaching periods with correct times
-- Use a CTE to handle conflict on period_number (there's no unique constraint, so delete+insert)
DELETE FROM period_schedules WHERE is_break = FALSE AND period_number BETWEEN 1 AND 8;

INSERT INTO period_schedules (period_number, label, start_time, end_time, is_break) VALUES
  (1, 'Period 1', '07:50:00', '08:30:00', FALSE),
  (2, 'Period 2', '08:35:00', '09:15:00', FALSE),
  (3, 'Period 3', '09:15:00', '09:55:00', FALSE),
  (4, 'Period 4', '09:55:00', '10:35:00', FALSE),
  (5, 'Period 5', '10:50:00', '11:30:00', FALSE),
  (6, 'Period 6', '11:30:00', '12:10:00', FALSE),
  (7, 'Period 7', '12:10:00', '12:50:00', FALSE),
  (8, 'Period 8', '12:50:00', '13:30:00', FALSE);

-- 4. Insert break rows (use negative period_numbers for ordering: -3=Assembly, -2=Marking, -1=Interval)
-- Delete any old break rows first
DELETE FROM period_schedules WHERE is_break = TRUE;

INSERT INTO period_schedules (period_number, label, start_time, end_time, is_break) VALUES
  (-3, 'Assembly',  '07:30:00', '07:50:00', TRUE),
  (-2, 'Marking',   '08:30:00', '08:35:00', TRUE),
  (-1, 'INTERVAL',  '10:35:00', '10:50:00', TRUE);

-- 5. Sync existing timetable_slots start_time/end_time to match the new period_schedules
UPDATE timetable_slots ts
SET start_time = ps.start_time,
    end_time = ps.end_time
FROM period_schedules ps
WHERE ts.period_number = ps.period_number
  AND ps.is_break = FALSE;
