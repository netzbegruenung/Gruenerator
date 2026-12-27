-- Vorabzugang („Next“, services/earlyAccess/): eine Zeile je Person und
-- Funktion. Ohne granted_at ist es eine Anfrage, mit granted_at die Freischaltung.
CREATE TABLE IF NOT EXISTS early_access_requests (
    user_id      UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    feature      TEXT NOT NULL,
    requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    granted_at   TIMESTAMPTZ,
    granted_by   UUID REFERENCES profiles(id) ON DELETE SET NULL,
    PRIMARY KEY (user_id, feature)
);
