-- ============================================
-- Migration V2: Profiles, Classrooms, Timetable
-- ============================================

-- 1. PROFILES: Add soft-delete and active flags
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS is_deleted BOOLEAN DEFAULT FALSE;

-- 2. CLASSROOMS: Add assigned teacher and primary subject
ALTER TABLE classrooms ADD COLUMN IF NOT EXISTS assigned_teacher_id UUID REFERENCES profiles(id);
ALTER TABLE classrooms ADD COLUMN IF NOT EXISTS primary_subject TEXT;

-- 3. TIMETABLE SLOTS TABLE
CREATE TABLE IF NOT EXISTS timetable_slots (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  day_of_week INT NOT NULL CHECK (day_of_week BETWEEN 1 AND 5),
  period_number INT NOT NULL CHECK (period_number BETWEEN 1 AND 8),
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  room_code TEXT NOT NULL REFERENCES classrooms(room_code),
  teacher_id UUID NOT NULL REFERENCES profiles(id),
  subject TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(day_of_week, period_number, room_code),
  UNIQUE(day_of_week, period_number, teacher_id)
);

CREATE INDEX IF NOT EXISTS idx_timetable_teacher ON timetable_slots(teacher_id);
CREATE INDEX IF NOT EXISTS idx_timetable_room ON timetable_slots(room_code);
CREATE INDEX IF NOT EXISTS idx_timetable_day ON timetable_slots(day_of_week);

-- 4. RLS for timetable_slots
ALTER TABLE timetable_slots ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can read timetable"
  ON timetable_slots FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Admins and principals can manage timetable"
  ON timetable_slots FOR ALL
  USING (get_user_role() IN ('admin', 'principal'));

-- 5. Function to safely disable a user
CREATE OR REPLACE FUNCTION disable_teacher(p_teacher_id UUID)
RETURNS void AS $$
BEGIN
  -- Mark profile as inactive
  UPDATE profiles SET is_active = false WHERE id = p_teacher_id;
  -- Unassign from classrooms
  UPDATE classrooms SET assigned_teacher_id = NULL WHERE assigned_teacher_id = p_teacher_id;
  -- Remove from future timetable slots
  DELETE FROM timetable_slots WHERE teacher_id = p_teacher_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 6. Function to soft-delete a user
CREATE OR REPLACE FUNCTION soft_delete_teacher(p_teacher_id UUID)
RETURNS void AS $$
BEGIN
  -- Mark profile as deleted and inactive
  UPDATE profiles SET is_deleted = true, is_active = false WHERE id = p_teacher_id;
  -- Unassign from classrooms
  UPDATE classrooms SET assigned_teacher_id = NULL WHERE assigned_teacher_id = p_teacher_id;
  -- Remove from timetable slots
  DELETE FROM timetable_slots WHERE teacher_id = p_teacher_id;
  -- Auto-close any active attendance sessions
  UPDATE attendance_logs SET status = 'auto_closed', check_out_at = NOW(),
    duration_mins = EXTRACT(EPOCH FROM (NOW() - check_in_at))::int / 60
  WHERE teacher_id = p_teacher_id AND status = 'active';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
