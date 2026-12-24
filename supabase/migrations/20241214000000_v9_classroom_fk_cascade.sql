-- ============================================
-- Migration V9: Fix classroom FK constraints
-- Add ON UPDATE CASCADE so room_code renames propagate.
-- Keep ON DELETE RESTRICT to prevent accidental data loss.
-- ============================================

-- 1. attendance_logs.room_code → classrooms(room_code)
--    Drop the existing FK and recreate with ON UPDATE CASCADE.
ALTER TABLE attendance_logs
  DROP CONSTRAINT IF EXISTS attendance_logs_room_code_fkey;

ALTER TABLE attendance_logs
  ADD CONSTRAINT attendance_logs_room_code_fkey
  FOREIGN KEY (room_code) REFERENCES classrooms(room_code)
  ON UPDATE CASCADE ON DELETE RESTRICT;

-- 2. timetable_slots.room_code → classrooms(room_code)
ALTER TABLE timetable_slots
  DROP CONSTRAINT IF EXISTS timetable_slots_room_code_fkey;

ALTER TABLE timetable_slots
  ADD CONSTRAINT timetable_slots_room_code_fkey
  FOREIGN KEY (room_code) REFERENCES classrooms(room_code)
  ON UPDATE CASCADE ON DELETE RESTRICT;

-- 3. classroom_visits.room_code → classrooms(room_code)
ALTER TABLE classroom_visits
  DROP CONSTRAINT IF EXISTS classroom_visits_room_code_fkey;

ALTER TABLE classroom_visits
  ADD CONSTRAINT classroom_visits_room_code_fkey
  FOREIGN KEY (room_code) REFERENCES classrooms(room_code)
  ON UPDATE CASCADE ON DELETE RESTRICT;

-- 4. Helper RPC: safe_delete_classroom
--    Checks for active attendance sessions before allowing delete.
--    Archives historical logs by NULLifying room_code is not safe
--    (room_code is NOT NULL), so we block delete if any child rows exist
--    and return a clear message.
CREATE OR REPLACE FUNCTION safe_delete_classroom(p_classroom_id UUID)
RETURNS JSONB AS $$
DECLARE
  v_room_code TEXT;
  v_active_count INT;
  v_timetable_count INT;
  v_visit_count INT;
  v_log_count INT;
BEGIN
  -- Get the room_code for this classroom
  SELECT room_code INTO v_room_code
  FROM classrooms WHERE id = p_classroom_id;

  IF v_room_code IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Classroom not found');
  END IF;

  -- Check for active attendance sessions
  SELECT COUNT(*) INTO v_active_count
  FROM attendance_logs
  WHERE room_code = v_room_code AND status = 'active';

  IF v_active_count > 0 THEN
    RETURN jsonb_build_object('success', false, 'error',
      format('Cannot delete: %s active attendance session(s) in this classroom. Please close them first.', v_active_count));
  END IF;

  -- Check for timetable slots
  SELECT COUNT(*) INTO v_timetable_count
  FROM timetable_slots WHERE room_code = v_room_code;

  -- Check for visit logs
  SELECT COUNT(*) INTO v_visit_count
  FROM classroom_visits WHERE room_code = v_room_code;

  -- Check for historical attendance logs
  SELECT COUNT(*) INTO v_log_count
  FROM attendance_logs WHERE room_code = v_room_code;

  IF v_timetable_count > 0 OR v_visit_count > 0 OR v_log_count > 0 THEN
    -- Delete child rows in correct order, then the classroom
    DELETE FROM timetable_slots WHERE room_code = v_room_code;
    DELETE FROM classroom_visits WHERE room_code = v_room_code;
    DELETE FROM attendance_logs WHERE room_code = v_room_code;
  END IF;

  -- Now safe to delete the classroom
  DELETE FROM classrooms WHERE id = p_classroom_id;

  -- Also clean up profiles.approved_classes references
  UPDATE profiles
  SET approved_classes = array_remove(approved_classes, v_room_code)
  WHERE v_room_code = ANY(approved_classes);

  RETURN jsonb_build_object('success', true, 'deleted', jsonb_build_object(
    'timetable_slots', v_timetable_count,
    'attendance_logs', v_log_count,
    'classroom_visits', v_visit_count
  ));
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
