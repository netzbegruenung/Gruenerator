-- „Von selbst merken" is on by default, for existing accounts too (decided
-- 26.12.2026). The column never recorded whether a person had switched it off
-- on purpose, so everyone starts on; the switch stays in Einstellungen →
-- Erinnerungen, and every automatic change is announced under the answer.
ALTER TABLE profiles ALTER COLUMN memory_auto_enabled SET DEFAULT TRUE;
UPDATE profiles SET memory_auto_enabled = TRUE WHERE memory_auto_enabled = FALSE;
