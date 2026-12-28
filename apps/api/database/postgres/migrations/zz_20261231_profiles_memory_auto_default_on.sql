-- „Von selbst merken" is on by default for new accounts. Existing accounts keep
-- their setting: the column never recorded whether a person had switched it off
-- on purpose, and the privacy policy had promised it stays off until they
-- switch it on.
ALTER TABLE profiles ALTER COLUMN memory_auto_enabled SET DEFAULT TRUE;
