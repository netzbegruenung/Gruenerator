-- Sharepics zur Qualitätskontrolle: nur nach Einwilligung (Art. 6 Abs. 1 lit. a,
-- Art. 9 Abs. 2 lit. a DSGVO). NULL = noch nicht gefragt, false = abgelehnt bzw.
-- widerrufen; der Zeitstempel ist der Nachweis der letzten Entscheidung.
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS sharepic_quality_consent BOOLEAN;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS sharepic_quality_consent_at TIMESTAMPTZ;

-- Eine Kopie der Spec je Chat-Sharepic (services/sharepicQuality/). Keine Bilder:
-- die Admin-Ansicht zeichnet die Spec im Browser. Fällt mit dem Canvas und mit
-- dem Konto weg; nach 90 Tagen löscht sie der Sweeper.
CREATE TABLE IF NOT EXISTS sharepic_quality_samples (
    canvas_id UUID PRIMARY KEY REFERENCES collaborative_documents(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    variant JSONB NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sharepic_quality_samples_created
    ON sharepic_quality_samples(created_at DESC, canvas_id DESC);
CREATE INDEX IF NOT EXISTS idx_sharepic_quality_samples_user ON sharepic_quality_samples(user_id);
