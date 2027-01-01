-- Stufe einer Funktion je Land (/admin/next): nur Admins, Next oder alle. Nur
-- Abweichungen: ohne Zeile gilt DEFAULT_STAGES in services/earlyAccess/.
CREATE TABLE IF NOT EXISTS early_access_stages (
    feature    TEXT NOT NULL,
    country    TEXT NOT NULL CHECK (country IN ('de-DE', 'de-AT')),
    stage      TEXT NOT NULL CHECK (stage IN ('admins', 'next', 'all')),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
    PRIMARY KEY (feature, country)
);
