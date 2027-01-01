-- Reihenfolge der Projekt-Widgets je Mitgliedschaft (Reiter „Widgets“).
-- Leer = Standardreihenfolge; Kennungen wie hidden_sidebar_cards (F0).
ALTER TABLE group_memberships ADD COLUMN IF NOT EXISTS widget_order TEXT[] NOT NULL DEFAULT '{}';
