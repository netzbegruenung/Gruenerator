-- Platz auf der beschlossenen Liste, wenn er vom Bewerbungsplatz abweicht
-- (verlorener Wahlgang, später auf einem anderen Platz gewählt). NULL: gleich
-- list_place, oder nicht auf der Liste, wenn elected = false.
ALTER TABLE convention_speeches ADD COLUMN IF NOT EXISTS elected_place integer;
