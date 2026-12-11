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

CREATE POLICY "Authenticated users can read subjects"
  ON subjects FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Admins and principals can manage subjects"
  ON subjects FOR ALL
  USING (get_user_role() IN ('admin', 'principal'));

-- 3. Add section to classrooms if not exists
ALTER TABLE classrooms ADD COLUMN IF NOT EXISTS section TEXT DEFAULT 'Secondary';

-- 4. Insert common Sri Lankan secondary school subjects
INSERT INTO subjects (name, code, section, grades) VALUES
  ('Mathematics', 'MATH', 'Secondary', '{6,7,8,9,10,11}'),
  ('Science', 'SCI', 'Secondary', '{6,7,8,9,10,11}'),
  ('English', 'ENG', 'Secondary', '{6,7,8,9,10,11,12,13}'),
  ('Sinhala', 'SIN', 'Secondary', '{6,7,8,9,10,11,12,13}'),
  ('Tamil', 'TAM', 'Secondary', '{6,7,8,9,10,11,12,13}'),
  ('History', 'HIS', 'Secondary', '{6,7,8,9,10,11}'),
  ('Geography', 'GEO', 'Secondary', '{6,7,8,9,10,11}'),
  ('Civic Education', 'CIV', 'Secondary', '{6,7,8,9,10,11}'),
  ('Religion', 'REL', 'Secondary', '{6,7,8,9,10,11,12,13}'),
  ('Health & Physical Education', 'HPE', 'Secondary', '{6,7,8,9,10,11}'),
  ('ICT', 'ICT', 'Secondary', '{6,7,8,9,10,11,12,13}'),
  ('Art', 'ART', 'Secondary', '{6,7,8,9,10,11}'),
  ('Music', 'MUS', 'Secondary', '{6,7,8,9,10,11}'),
  ('Drama', 'DRA', 'Secondary', '{6,7,8,9,10,11}'),
  ('Dancing', 'DAN', 'Secondary', '{6,7,8,9,10,11}'),
  ('Practical & Technical Skills', 'PTS', 'Secondary', '{6,7,8,9,10,11}'),
  ('Physics', 'PHY', 'Secondary', '{12,13}'),
  ('Chemistry', 'CHE', 'Secondary', '{12,13}'),
  ('Biology', 'BIO', 'Secondary', '{12,13}'),
  ('Combined Mathematics', 'CMATH', 'Secondary', '{12,13}'),
  ('Accounting', 'ACC', 'Secondary', '{12,13}'),
  ('Business Studies', 'BUS', 'Secondary', '{12,13}'),
  ('Economics', 'ECO', 'Secondary', '{12,13}'),
  ('Political Science', 'POL', 'Secondary', '{12,13}'),
  ('Logic', 'LOG', 'Secondary', '{12,13}'),
  ('Sinhala Literature', 'SINL', 'Secondary', '{12,13}'),
  ('Tamil Literature', 'TAML', 'Secondary', '{12,13}'),
  ('Engineering Technology', 'ET', 'Secondary', '{12,13}'),
  ('Bio Systems Technology', 'BST', 'Secondary', '{12,13}'),
  ('Science for Technology', 'SFT', 'Secondary', '{12,13}')
ON CONFLICT (name) DO NOTHING;
