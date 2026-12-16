-- Läufe des Offboardings aus dem Grünen Netz, gestartet im Admin-Panel
-- (/admin/offboarding). Nur Zahlen, keine Personen: wer offboardet wurde,
-- steht danach nirgends mehr im Grünerator.
--
-- Der partielle Unique-Index lässt höchstens einen laufenden Lauf zu, auch
-- über Cluster-Worker hinweg. Ein Lauf, dessen Prozess stirbt, bleibt auf
-- 'running' stehen; der nächste Start setzt ihn nach zwei Stunden auf 'failed'
-- (services/admin/offboardingRuns.ts).
CREATE TABLE IF NOT EXISTS offboarding_runs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  status TEXT NOT NULL CHECK (status IN ('running', 'success', 'failed')),
  started_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  anonymized INTEGER NOT NULL DEFAULT 0,
  not_found INTEGER NOT NULL DEFAULT 0,
  failed INTEGER NOT NULL DEFAULT 0,
  retries_processed INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS offboarding_runs_one_running
  ON offboarding_runs ((true)) WHERE status = 'running';

CREATE INDEX IF NOT EXISTS idx_offboarding_runs_started_at
  ON offboarding_runs (started_at DESC);
