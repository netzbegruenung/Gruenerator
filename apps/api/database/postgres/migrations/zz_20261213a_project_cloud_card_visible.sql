-- zz_20261209g hat die Karte „Cloud“ auch bei bestehenden Mitgliedern
-- ausgeblendet, darunter Projekte, die schon einen Wolke-Ordner oder
-- Drive-Dateien verbunden hatten. Dort war danach nicht mehr zu sehen, woher
-- die Dateien kommen, und kein Weg, eine Ablage zu verbinden oder zu trennen.
-- Wer in einem solchen Projekt ist, sieht die Karte wieder; seitdem verbindet
-- blendet jedes Anhängen sie für alle Mitglieder ein (`showCloudCardToMembers`).
UPDATE group_memberships m
   SET hidden_sidebar_cards = array_remove(m.hidden_sidebar_cards, 'cloud')
 WHERE 'cloud' = ANY (m.hidden_sidebar_cards)
   AND EXISTS (SELECT 1 FROM group_cloud_sources s WHERE s.group_id = m.group_id);
