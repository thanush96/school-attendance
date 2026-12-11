-- ============================================
-- Migration V4: Add title/salutation to profiles
-- ============================================
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS title TEXT DEFAULT 'Mr.';
