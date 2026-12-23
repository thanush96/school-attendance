-- ============================================
-- Migration V7: Principal Classroom Visits
-- ============================================

CREATE TABLE IF NOT EXISTS classroom_visits (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  visitor_id UUID NOT NULL REFERENCES profiles(id),
  room_code TEXT NOT NULL REFERENCES classrooms(room_code),
  purpose TEXT NOT NULL DEFAULT 'Classroom Observation',
  notes TEXT,
  remarks TEXT,
  started_at TIMESTAMPTZ NOT NULL,
  ended_at TIMESTAMPTZ,
  duration_mins INT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_visits_visitor ON classroom_visits(visitor_id);
CREATE INDEX IF NOT EXISTS idx_visits_room ON classroom_visits(room_code);
CREATE INDEX IF NOT EXISTS idx_visits_started ON classroom_visits(started_at);

ALTER TABLE classroom_visits ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  CREATE POLICY "Admins and principals can manage visits"
    ON classroom_visits FOR ALL USING (get_user_role() IN ('admin', 'principal'));
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE POLICY "Visitors can read own visits"
    ON classroom_visits FOR SELECT USING (visitor_id = auth.uid());
EXCEPTION WHEN duplicate_object THEN null;
END $$;
