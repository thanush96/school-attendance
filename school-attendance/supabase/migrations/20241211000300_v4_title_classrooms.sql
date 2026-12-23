-- ============================================
-- Migration V4: Add title + fix classrooms
-- ============================================
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS title TEXT DEFAULT 'Mr.';

-- Allow section_or_stream to be empty
ALTER TABLE classrooms ALTER COLUMN section_or_stream SET DEFAULT '';
ALTER TABLE classrooms ALTER COLUMN section_or_stream DROP NOT NULL;
