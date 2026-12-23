-- ============================================
-- Migration V5: Classrooms + Profile Updates
-- ============================================

-- 0. Allow staff_id to be auto-generated for admins
ALTER TABLE profiles ALTER COLUMN staff_id DROP NOT NULL;
ALTER TABLE profiles ALTER COLUMN staff_id SET DEFAULT NULL;

-- Exact 8 Classrooms

-- 1. Upsert the 8 classrooms (idempotent)
INSERT INTO classrooms (room_code, grade, section_or_stream, display_name, section) VALUES
  ('G06', 6, '', 'Grade 6', 'Junior Secondary'),
  ('G07', 7, '', 'Grade 7', 'Junior Secondary'),
  ('G08', 8, '', 'Grade 8', 'Junior Secondary'),
  ('G09', 9, '', 'Grade 9', 'Junior Secondary'),
  ('G10', 10, '', 'Grade 10', 'Senior Secondary (O/L)'),
  ('G11', 11, '', 'Grade 11', 'Senior Secondary (O/L)'),
  ('G12-ARTS', 12, 'Arts', 'Grade 12 - Arts', 'Collegiate (A/L)'),
  ('G13-ARTS', 13, 'Arts', 'Grade 13 - Arts', 'Collegiate (A/L)')
ON CONFLICT (room_code) DO UPDATE SET
  grade = EXCLUDED.grade,
  section_or_stream = EXCLUDED.section_or_stream,
  display_name = EXCLUDED.display_name,
  section = EXCLUDED.section;

-- 2. Migrate old attendance_logs references to new room_codes
-- Map legacy codes like 6, 6A, 7, 7A etc. to G06, G07...
UPDATE attendance_logs SET room_code = 'G06' WHERE room_code IN ('6', '6A', '6B', '6C');
UPDATE attendance_logs SET room_code = 'G07' WHERE room_code IN ('7', '7A', '7B', '7C');
UPDATE attendance_logs SET room_code = 'G08' WHERE room_code IN ('8', '8A', '8B', '8C');
UPDATE attendance_logs SET room_code = 'G09' WHERE room_code IN ('9', '9A', '9B', '9C');
UPDATE attendance_logs SET room_code = 'G10' WHERE room_code IN ('10', '10A', '10B', '10C');
UPDATE attendance_logs SET room_code = 'G11' WHERE room_code IN ('11', '11A', '11B', '11C');
UPDATE attendance_logs SET room_code = 'G12-ARTS' WHERE room_code IN ('12', '12A', '12ARTS', '12ART', '12-ARTS');
UPDATE attendance_logs SET room_code = 'G13-ARTS' WHERE room_code IN ('13', '13A', '13ARTS', '13ART', '13-ARTS');

-- 3. Migrate timetable_slots references
UPDATE timetable_slots SET room_code = 'G06' WHERE room_code IN ('6', '6A', '6B', '6C');
UPDATE timetable_slots SET room_code = 'G07' WHERE room_code IN ('7', '7A', '7B', '7C');
UPDATE timetable_slots SET room_code = 'G08' WHERE room_code IN ('8', '8A', '8B', '8C');
UPDATE timetable_slots SET room_code = 'G09' WHERE room_code IN ('9', '9A', '9B', '9C');
UPDATE timetable_slots SET room_code = 'G10' WHERE room_code IN ('10', '10A', '10B', '10C');
UPDATE timetable_slots SET room_code = 'G11' WHERE room_code IN ('11', '11A', '11B', '11C');
UPDATE timetable_slots SET room_code = 'G12-ARTS' WHERE room_code IN ('12', '12A', '12ARTS', '12ART', '12-ARTS');
UPDATE timetable_slots SET room_code = 'G13-ARTS' WHERE room_code IN ('13', '13A', '13ARTS', '13ART', '13-ARTS');

-- 4. Update profiles.approved_classes arrays
UPDATE profiles SET approved_classes = ARRAY(
  SELECT DISTINCT CASE
    WHEN c = '6' OR c = '6A' THEN 'G06'
    WHEN c = '7' OR c = '7A' THEN 'G07'
    WHEN c = '8' OR c = '8A' THEN 'G08'
    WHEN c = '9' OR c = '9A' THEN 'G09'
    WHEN c = '10' OR c = '10A' THEN 'G10'
    WHEN c = '11' OR c = '11A' THEN 'G11'
    WHEN c = '12' OR c = '12A' OR c = '12ARTS' THEN 'G12-ARTS'
    WHEN c = '13' OR c = '13A' OR c = '13ARTS' THEN 'G13-ARTS'
    ELSE c
  END
  FROM unnest(approved_classes) AS c
)
WHERE array_length(approved_classes, 1) > 0;

-- 5. Remove old classroom rows that are no longer needed
-- Only delete classrooms NOT in our 8 and NOT referenced by attendance_logs or timetable_slots
DELETE FROM classrooms
WHERE room_code NOT IN ('G06', 'G07', 'G08', 'G09', 'G10', 'G11', 'G12-ARTS', 'G13-ARTS')
  AND room_code NOT IN (SELECT DISTINCT room_code FROM attendance_logs)
  AND room_code NOT IN (SELECT DISTINCT room_code FROM timetable_slots);
