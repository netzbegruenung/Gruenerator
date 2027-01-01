-- Reisekosten je Gliederung (experimentell, Einstellungen → Reisekosten).
--
-- Die Person wählt ihren Landesverband oder den Bundesverband; dessen Formular
-- und Sätze nutzt der Chat. NRW ist eingebaut (Vorlage im internen Repo), jede
-- andere Gliederung bekommt ihre Vorgabe hier: von ihren Admins (user_id NULL,
-- LV-Admins bzw. Instanz-Admins für `bund`) oder, solange die fehlt, von der
-- Person selbst (user_id gesetzt).
--
-- Das Formular liegt als Bytes in der Zeile: ein leeres Formular ist klein, und
-- so räumt die Kaskade bei Kontolöschung mit ab. `formular_felder` ist die
-- erkannte Feldliste samt Zuordnung zu den Abrechnungswerten; `saetze` sind die
-- aus dem Formular gelesenen bzw. von Hand gesetzten Sätze.
ALTER TABLE reisekosten_profile ADD COLUMN IF NOT EXISTS gliederung TEXT;

CREATE TABLE IF NOT EXISTS reisekosten_vorgaben (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    gliederung TEXT NOT NULL,
    user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
    saetze JSONB,
    saetze_aus_formular BOOLEAN NOT NULL DEFAULT false,
    saetze_fehlen JSONB NOT NULL DEFAULT '[]'::jsonb,
    formular_name TEXT,
    formular_art TEXT CHECK (formular_art IN ('pdf', 'xlsx')),
    formular_fuellart TEXT CHECK (formular_fuellart IN ('acroform', 'flach', 'zellen')),
    formular_bytes BYTEA,
    formular_felder JSONB,
    formular_hochgeladen_am TIMESTAMPTZ,
    updated_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_reisekosten_vorgaben_gliederung
    ON reisekosten_vorgaben (gliederung) WHERE user_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_reisekosten_vorgaben_person
    ON reisekosten_vorgaben (user_id, gliederung) WHERE user_id IS NOT NULL;
