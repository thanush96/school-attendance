-- ============================================
-- School Attendance Tracker - Initial Schema
-- ============================================

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================
-- 1. PROFILES TABLE
-- ============================================
DO $$ BEGIN
  CREATE TYPE user_role AS ENUM ('teacher', 'principal', 'admin');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  staff_id TEXT UNIQUE,
  full_name TEXT NOT NULL,
  username TEXT UNIQUE NOT NULL,
  role user_role NOT NULL DEFAULT 'teacher',
  subjects TEXT[] DEFAULT '{}',
  approved_classes TEXT[] DEFAULT '{}',
  phone TEXT,
  must_change_password BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- 2. CLASSROOMS TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS classrooms (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  room_code TEXT UNIQUE NOT NULL,
  grade INT NOT NULL CHECK (grade BETWEEN 6 AND 13),
  section_or_stream TEXT DEFAULT '',
  display_name TEXT NOT NULL
);

-- ============================================
-- 3. PERIOD SCHEDULES TABLE
-- ============================================
CREATE TABLE IF NOT EXISTS period_schedules (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  period_number INT NOT NULL CHECK (period_number BETWEEN 1 AND 8),
  label TEXT NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL
);

-- Insert default period schedule
INSERT INTO period_schedules (period_number, label, start_time, end_time) VALUES
  (1, 'Period 1', '07:30', '08:10'),
  (2, 'Period 2', '08:10', '08:50'),
  (3, 'Period 3', '08:50', '09:30'),
  (4, 'Period 4', '09:50', '10:30'),
  (5, 'Period 5', '10:30', '11:10'),
  (6, 'Period 6', '11:10', '11:50'),
  (7, 'Period 7', '12:30', '13:10'),
  (8, 'Period 8', '13:10', '13:50')
ON CONFLICT DO NOTHING;

-- ============================================
-- 4. ATTENDANCE LOGS TABLE
-- ============================================
DO $$ BEGIN
  CREATE TYPE period_type AS ENUM ('regular', 'relief', 'double_period');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE attendance_status AS ENUM ('active', 'completed', 'auto_closed', 'edited_by_admin');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

CREATE TABLE IF NOT EXISTS attendance_logs (
  id UUID PRIMARY KEY,
  teacher_id UUID NOT NULL REFERENCES profiles(id),
  room_code TEXT NOT NULL REFERENCES classrooms(room_code),
  subject TEXT NOT NULL,
  period_type period_type NOT NULL DEFAULT 'regular',
  check_in_at TIMESTAMPTZ NOT NULL,
  check_out_at TIMESTAMPTZ,
  duration_mins INT,
  lesson_note TEXT,
  status attendance_status NOT NULL DEFAULT 'active',
  synced_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_attendance_teacher ON attendance_logs(teacher_id);
CREATE INDEX IF NOT EXISTS idx_attendance_room ON attendance_logs(room_code);
CREATE INDEX IF NOT EXISTS idx_attendance_checkin ON attendance_logs(check_in_at);
CREATE INDEX IF NOT EXISTS idx_attendance_status ON attendance_logs(status);

-- ============================================
-- 5. ROW LEVEL SECURITY POLICIES
-- ============================================
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE classrooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE period_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE attendance_logs ENABLE ROW LEVEL SECURITY;

-- Helper function to get current user's role
CREATE OR REPLACE FUNCTION get_user_role()
RETURNS user_role AS $$
  SELECT role FROM profiles WHERE id = auth.uid();
$$ LANGUAGE sql SECURITY DEFINER STABLE;

-- PROFILES policies
DO $$ BEGIN
  CREATE POLICY "Users can read own profile"
    ON profiles FOR SELECT USING (id = auth.uid());
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE POLICY "Admins and principals can read all profiles"
    ON profiles FOR SELECT USING (get_user_role() IN ('admin', 'principal'));
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE POLICY "Admins and principals can insert profiles"
    ON profiles FOR INSERT WITH CHECK (get_user_role() IN ('admin', 'principal'));
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE POLICY "Admins and principals can update profiles"
    ON profiles FOR UPDATE USING (get_user_role() IN ('admin', 'principal'));
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE POLICY "Users can update own must_change_password"
    ON profiles FOR UPDATE USING (id = auth.uid()) WITH CHECK (id = auth.uid());
EXCEPTION WHEN duplicate_object THEN null;
END $$;

-- CLASSROOMS policies
DO $$ BEGIN
  CREATE POLICY "Authenticated users can read classrooms"
    ON classrooms FOR SELECT TO authenticated USING (true);
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE POLICY "Admins and principals can manage classrooms"
    ON classrooms FOR ALL USING (get_user_role() IN ('admin', 'principal'));
EXCEPTION WHEN duplicate_object THEN null;
END $$;

-- PERIOD_SCHEDULES policies
DO $$ BEGIN
  CREATE POLICY "Authenticated users can read period schedules"
    ON period_schedules FOR SELECT TO authenticated USING (true);
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE POLICY "Admins and principals can manage period schedules"
    ON period_schedules FOR ALL USING (get_user_role() IN ('admin', 'principal'));
EXCEPTION WHEN duplicate_object THEN null;
END $$;

-- ATTENDANCE_LOGS policies
DO $$ BEGIN
  CREATE POLICY "Teachers can insert own attendance logs"
    ON attendance_logs FOR INSERT WITH CHECK (teacher_id = auth.uid());
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE POLICY "Teachers can read own attendance logs"
    ON attendance_logs FOR SELECT USING (teacher_id = auth.uid());
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE POLICY "Teachers can update own active logs"
    ON attendance_logs FOR UPDATE USING (teacher_id = auth.uid() AND status = 'active');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE POLICY "Admins and principals can read all attendance logs"
    ON attendance_logs FOR SELECT USING (get_user_role() IN ('admin', 'principal'));
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE POLICY "Admins and principals can update attendance logs"
    ON attendance_logs FOR UPDATE USING (get_user_role() IN ('admin', 'principal'));
EXCEPTION WHEN duplicate_object THEN null;
END $$;

-- ============================================
-- 6. FUNCTION: Upsert attendance (for sync)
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
    check_out_at = COALESCE(EXCLUDED.check_out_at, attendance_logs.check_out_at),
    duration_mins = COALESCE(EXCLUDED.duration_mins, attendance_logs.duration_mins),
    lesson_note = COALESCE(EXCLUDED.lesson_note, attendance_logs.lesson_note),
    status = EXCLUDED.status,
    synced_at = NOW();
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
