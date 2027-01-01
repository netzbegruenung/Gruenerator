-- Einwilligung je Push-Gerät (#6820, Art. 7 Abs. 1 DSGVO).
--
-- `consented_at` ist die Serverzeit des „Zustimmen“ im App-Dialog vor dem
-- Systemdialog; ein Tokenwechsel übernimmt den Stempel der ersten Anmeldung.
-- `consent_version` ist die Fassung des Einwilligungstexts
-- (`PUSH_CONSENT_VERSION` in @gruenerator/contracts).
--
-- Zeilen von vor dem Dialog haben keine Einwilligung und werden gelöscht; die
-- App merkt das bei der nächsten Anmeldung (fehlender Stempel im lokalen
-- Zustand) und zeigt den Schalter aus. Es sind nur Testgeräte: Push war vor
-- diesem Stand in keinem Store-Build.
ALTER TABLE push_devices ADD COLUMN IF NOT EXISTS consented_at TIMESTAMPTZ;
ALTER TABLE push_devices ADD COLUMN IF NOT EXISTS consent_version TEXT;
DELETE FROM push_devices WHERE consented_at IS NULL OR consent_version IS NULL;
ALTER TABLE push_devices ALTER COLUMN consented_at SET NOT NULL;
ALTER TABLE push_devices ALTER COLUMN consent_version SET NOT NULL;
