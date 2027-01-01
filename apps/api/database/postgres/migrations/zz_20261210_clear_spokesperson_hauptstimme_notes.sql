-- Der Seed vom 03.12.2026 gab drei Zitatgeber*innen „Hauptstimme" als Notiz
-- mit — eine Wertung aus dem alten Rezepttext, die keine Auskunft trägt.
-- Nur exakt die Seed-Werte werden geändert; was eine LV-Admin eingetragen
-- hat, bleibt.
UPDATE landesverband_spokespeople
   SET note = NULL, updated_at = now()
 WHERE (landesverband_id = 'hessen' AND name = 'Anna Lührmann'
        AND note = 'Die aktuelle Hauptstimme.')
    OR (landesverband_id = 'saarland' AND name = 'Volker Morbe'
        AND note = 'Hauptstimme für alle Landesthemen.');

UPDATE landesverband_spokespeople
   SET note = 'Die Doppelrolle in jeder PM ausschreiben.', updated_at = now()
 WHERE landesverband_id = 'mecklenburg-vorpommern' AND name = 'Claudia Müller'
   AND note = 'Hauptstimme, Brücke zwischen Bund und Land. Die Doppelrolle in jeder PM ausschreiben.';
