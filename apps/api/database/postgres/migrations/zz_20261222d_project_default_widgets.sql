-- Widget-Anordnung, die für alle im Projekt gilt, die sich selbst noch nichts
-- eingerichtet haben: {"main": [...], "side": [...]}. NULL = eingebauter Standard.
-- Schreiben dürfen nur Projekt-Admins (updateGroupInfo).
ALTER TABLE groups ADD COLUMN IF NOT EXISTS default_widget_layout JSONB;
