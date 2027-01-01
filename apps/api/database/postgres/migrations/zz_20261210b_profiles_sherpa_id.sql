-- Sherpa-ID aus dem Grünen Netz (Claim `uidnumber` im ID-Token).
--
-- Die Keycloak-ID des Grünen Netzes wechselt, sobald ein LDAP-Eintrag gelöscht
-- und aus Sherpa neu synchronisiert wird; die Sherpa-ID ist dort die
-- systemübergreifende Kennung. Wir sammeln sie ab dem 10.12.2026 bei jedem
-- Login (`config/sherpaIdSync.ts`), damit der Keycloak-Broker frühestens am
-- 10.12.2027 Personen an ihr statt am wechselnden `sub` wiedererkennen kann.
-- Bewusst ohne UNIQUE: eine doppelte Sherpa-ID darf keinen Login scheitern
-- lassen; die Admin-Seite zählt Dubletten stattdessen.
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS sherpa_id TEXT;
CREATE INDEX IF NOT EXISTS idx_profiles_sherpa_id ON profiles(sherpa_id) WHERE sherpa_id IS NOT NULL;
