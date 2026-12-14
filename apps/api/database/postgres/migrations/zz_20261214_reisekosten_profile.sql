-- Feste Angaben für Reisekostenabrechnungen (Einstellungen → Reisekosten).
--
-- Funktion, Wahl/Beschluss, Anschrift und Telefon liegen hier, damit der Chat
-- sie in jede Abrechnung einträgt — die Anschrift ist zugleich der Start jeder
-- Reise. Die Bankverbindung bleibt bewusst im Browser (localStorage): der Chat
-- lässt sie im Formular leer, der Web-Assistent füllt sie dort ein.
CREATE TABLE IF NOT EXISTS reisekosten_profile (
    user_id UUID PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
    funktion TEXT NOT NULL DEFAULT '',
    wahl_beschluss_vom TEXT NOT NULL DEFAULT '',
    strasse TEXT NOT NULL DEFAULT '',
    hausnr TEXT NOT NULL DEFAULT '',
    plz TEXT NOT NULL DEFAULT '',
    ort TEXT NOT NULL DEFAULT '',
    telefon TEXT NOT NULL DEFAULT '',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Der Chat, in dem eine Abrechnung entstand: ein späterer Turn desselben Chats
-- bearbeitet sie weiter, statt eine zweite anzulegen.
ALTER TABLE reisekosten_abrechnungen
    ADD COLUMN IF NOT EXISTS thread_id UUID REFERENCES chat_threads(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_reisekosten_abrechnungen_thread
    ON reisekosten_abrechnungen (user_id, thread_id) WHERE thread_id IS NOT NULL AND deleted_at IS NULL;
