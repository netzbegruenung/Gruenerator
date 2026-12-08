-- Der Seed vom 03.12.2026 gab Anna Lührmann (Hessen) die Notiz
-- „Die aktuelle Hauptstimme." mit — eine Wertung aus dem alten Rezepttext,
-- die keine Auskunft trägt. Nur exakt dieser Seed-Wert wird geleert; was
-- eine LV-Admin eingetragen hat, bleibt.
UPDATE landesverband_spokespeople
   SET note = NULL, updated_at = now()
 WHERE landesverband_id = 'hessen'
   AND name = 'Anna Lührmann'
   AND note = 'Die aktuelle Hauptstimme.';
