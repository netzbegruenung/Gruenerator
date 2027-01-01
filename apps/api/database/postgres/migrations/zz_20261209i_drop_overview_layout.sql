-- Die wählbare Übersicht „Zeitleiste" ist wieder weg; die Spalte gab es nur
-- auf Entwicklungs-Instanzen.
ALTER TABLE group_memberships DROP COLUMN IF EXISTS overview_layout;
-- Zwei Widget-Spalten: was im breiten Hauptbereich steht, in Reihenfolge; der
-- Rest steht in der Seitenleiste. Standard: die Aktivität vorn.
ALTER TABLE group_memberships ADD COLUMN IF NOT EXISTS main_widgets TEXT[] NOT NULL DEFAULT '{aktivitaet}';
-- Das Widget „Chats" ist neu und standardmäßig aus.
ALTER TABLE group_memberships
  ALTER COLUMN hidden_sidebar_cards SET DEFAULT '{mitglieder,cloud,aufgaben,chats}';
-- Auf Entwicklungs-Instanzen stand die Aktivität kurz als ausgeblendet; sie ist jetzt Hauptbereich.
UPDATE group_memberships
   SET hidden_sidebar_cards = array_remove(hidden_sidebar_cards, 'aktivitaet');
UPDATE group_memberships
   SET hidden_sidebar_cards = array_append(hidden_sidebar_cards, 'chats')
 WHERE NOT ('chats' = ANY (hidden_sidebar_cards));
