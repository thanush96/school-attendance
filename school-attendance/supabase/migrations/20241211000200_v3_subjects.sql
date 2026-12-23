-- ============================================
-- Migration V3: Subjects Master Table
-- ============================================

-- 1. SUBJECTS TABLE
CREATE TABLE IF NOT EXISTS subjects (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT UNIQUE NOT NULL,
  code TEXT,
  section TEXT DEFAULT 'Secondary',
  grades INT[] DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_subjects_name ON subjects(name);
CREATE INDEX IF NOT EXISTS idx_subjects_section ON subjects(section);

-- 2. RLS for subjects
ALTER TABLE subjects ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  CREATE POLICY "Authenticated users can read subjects"
    ON subjects FOR SELECT TO authenticated USING (true);
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE POLICY "Admins and principals can manage subjects"
    ON subjects FOR ALL USING (get_user_role() IN ('admin', 'principal'));
EXCEPTION WHEN duplicate_object THEN null;
END $$;

-- 3. Add section to classrooms if not exists
ALTER TABLE classrooms ADD COLUMN IF NOT EXISTS section TEXT DEFAULT 'Junior Secondary';

-- 4. Insert common Sri Lankan school subjects by section

-- Junior Secondary (Grades 6-9)
INSERT INTO subjects (name, code, section, grades) VALUES
  ('Mathematics', 'MATH', 'Junior Secondary', '{6,7,8,9}'),
  ('Science', 'SCI', 'Junior Secondary', '{6,7,8,9}'),
  ('English', 'ENG', 'Junior Secondary', '{6,7,8,9}'),
  ('Sinhala', 'SIN', 'Junior Secondary', '{6,7,8,9}'),
  ('Tamil', 'TAM', 'Junior Secondary', '{6,7,8,9}'),
  ('History', 'HIS', 'Junior Secondary', '{6,7,8,9}'),
  ('Geography', 'GEO', 'Junior Secondary', '{6,7,8,9}'),
  ('Civic Education', 'CIV', 'Junior Secondary', '{6,7,8,9}'),
  ('Religion', 'REL', 'Junior Secondary', '{6,7,8,9}'),
  ('Health & Physical Education', 'HPE', 'Junior Secondary', '{6,7,8,9}'),
  ('ICT', 'ICT', 'Junior Secondary', '{6,7,8,9}'),
  ('Art', 'ART', 'Junior Secondary', '{6,7,8,9}'),
  ('Music', 'MUS', 'Junior Secondary', '{6,7,8,9}'),
  ('Drama', 'DRA', 'Junior Secondary', '{6,7,8,9}'),
  ('Dancing', 'DAN', 'Junior Secondary', '{6,7,8,9}'),
  ('Practical & Technical Skills', 'PTS', 'Junior Secondary', '{6,7,8,9}')
ON CONFLICT (name) DO NOTHING;

-- Senior Secondary O/L (Grades 10-11)
INSERT INTO subjects (name, code, section, grades) VALUES
  ('Mathematics (O/L)', 'MATH-OL', 'Senior Secondary (O/L)', '{10,11}'),
  ('Science (O/L)', 'SCI-OL', 'Senior Secondary (O/L)', '{10,11}'),
  ('English (O/L)', 'ENG-OL', 'Senior Secondary (O/L)', '{10,11}'),
  ('Sinhala (O/L)', 'SIN-OL', 'Senior Secondary (O/L)', '{10,11}'),
  ('Tamil (O/L)', 'TAM-OL', 'Senior Secondary (O/L)', '{10,11}'),
  ('History (O/L)', 'HIS-OL', 'Senior Secondary (O/L)', '{10,11}'),
  ('Geography (O/L)', 'GEO-OL', 'Senior Secondary (O/L)', '{10,11}'),
  ('Civic Education (O/L)', 'CIV-OL', 'Senior Secondary (O/L)', '{10,11}'),
  ('Religion (O/L)', 'REL-OL', 'Senior Secondary (O/L)', '{10,11}'),
  ('Health & Physical Education (O/L)', 'HPE-OL', 'Senior Secondary (O/L)', '{10,11}'),
  ('ICT (O/L)', 'ICT-OL', 'Senior Secondary (O/L)', '{10,11}'),
  ('Commerce (O/L)', 'COM-OL', 'Senior Secondary (O/L)', '{10,11}'),
  ('Entrepreneurship Studies (O/L)', 'ENT-OL', 'Senior Secondary (O/L)', '{10,11}'),
  ('Agriculture (O/L)', 'AGR-OL', 'Senior Secondary (O/L)', '{10,11}'),
  ('Home Economics (O/L)', 'HEC-OL', 'Senior Secondary (O/L)', '{10,11}'),
  ('Art (O/L)', 'ART-OL', 'Senior Secondary (O/L)', '{10,11}'),
  ('Music (O/L)', 'MUS-OL', 'Senior Secondary (O/L)', '{10,11}'),
  ('Dancing (O/L)', 'DAN-OL', 'Senior Secondary (O/L)', '{10,11}'),
  ('Drama (O/L)', 'DRA-OL', 'Senior Secondary (O/L)', '{10,11}')
ON CONFLICT (name) DO NOTHING;

-- Collegiate A/L (Grades 12-13)
INSERT INTO subjects (name, code, section, grades) VALUES
  ('Physics', 'PHY', 'Collegiate (A/L)', '{12,13}'),
  ('Chemistry', 'CHE', 'Collegiate (A/L)', '{12,13}'),
  ('Biology', 'BIO', 'Collegiate (A/L)', '{12,13}'),
  ('Combined Mathematics', 'CMATH', 'Collegiate (A/L)', '{12,13}'),
  ('Accounting', 'ACC', 'Collegiate (A/L)', '{12,13}'),
  ('Business Studies', 'BUS', 'Collegiate (A/L)', '{12,13}'),
  ('Economics', 'ECO', 'Collegiate (A/L)', '{12,13}'),
  ('Political Science', 'POL', 'Collegiate (A/L)', '{12,13}'),
  ('Logic', 'LOG', 'Collegiate (A/L)', '{12,13}'),
  ('Sinhala Literature', 'SINL', 'Collegiate (A/L)', '{12,13}'),
  ('Tamil Literature', 'TAML', 'Collegiate (A/L)', '{12,13}'),
  ('Engineering Technology', 'ET', 'Collegiate (A/L)', '{12,13}'),
  ('Bio Systems Technology', 'BST', 'Collegiate (A/L)', '{12,13}'),
  ('Science for Technology', 'SFT', 'Collegiate (A/L)', '{12,13}'),
  ('English (A/L)', 'ENG-AL', 'Collegiate (A/L)', '{12,13}'),
  ('Religion (A/L)', 'REL-AL', 'Collegiate (A/L)', '{12,13}'),
  ('ICT (A/L)', 'ICT-AL', 'Collegiate (A/L)', '{12,13}')
ON CONFLICT (name) DO NOTHING;
