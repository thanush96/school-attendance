-- ============================================
-- Migration V10: Fix upsert_attendance to prevent
-- stale checkin replays from overwriting checkouts.
-- ============================================

CREATE OR REPLACE FUNCTION upsert_attendance(
  p_id UUID,
  p_teacher_id UUID,
  p_room_code TEXT,
  p_subject TEXT,
  p_period_type period_type,
  p_check_in_at TIMESTAMPTZ,
  p_check_out_at TIMESTAMPTZ DEFAULT NULL,
  p_duration_mins INT DEFAULT NULL,
  p_lesson_note TEXT DEFAULT NULL,
  p_status attendance_status DEFAULT 'active'
)
RETURNS void AS $$
BEGIN
  INSERT INTO attendance_logs (id, teacher_id, room_code, subject, period_type, check_in_at, check_out_at, duration_mins, lesson_note, status, synced_at)
  VALUES (p_id, p_teacher_id, p_room_code, p_subject, p_period_type, p_check_in_at, p_check_out_at, p_duration_mins, p_lesson_note, p_status, NOW())
  ON CONFLICT (id) DO UPDATE SET
    -- Only update check_out_at if the incoming value is non-null, OR keep existing
    check_out_at = COALESCE(EXCLUDED.check_out_at, attendance_logs.check_out_at),
    duration_mins = COALESCE(EXCLUDED.duration_mins, attendance_logs.duration_mins),
    lesson_note = COALESCE(EXCLUDED.lesson_note, attendance_logs.lesson_note),
    -- NEVER regress status: if already completed/auto_closed/edited_by_admin, keep it
    status = CASE
      WHEN attendance_logs.status IN ('completed', 'auto_closed', 'edited_by_admin') THEN attendance_logs.status
      ELSE EXCLUDED.status
    END,
    synced_at = NOW();
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
