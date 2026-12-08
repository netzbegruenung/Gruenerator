-- Projekt-Ansicht je Mitgliedschaft: wann die Person das Projekt zuletzt
-- angesehen hat (für „neu seit dem letzten Besuch"), welche Karten der
-- Seitenleiste sie ausgeblendet hat und mit welcher Ansicht das Projekt für sie
-- öffnet. Die Kartenkennungen und Ansichten sind F0 (enum in den Contracts).
-- Mitglieder sind standardmäßig ausgeblendet (eigener Reiter); der Standard
-- spiegelt DEFAULT_HIDDEN_SIDEBAR_CARDS in den Contracts.
ALTER TABLE group_memberships ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ;
ALTER TABLE group_memberships ADD COLUMN IF NOT EXISTS hidden_sidebar_cards TEXT[] NOT NULL DEFAULT '{mitglieder}';
ALTER TABLE group_memberships ADD COLUMN IF NOT EXISTS start_view TEXT;
