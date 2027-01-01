-- Cloud und Aufgaben sind standardmäßig ausgeblendet (wie die Mitglieder).
ALTER TABLE group_memberships
  ALTER COLUMN hidden_sidebar_cards SET DEFAULT '{mitglieder,cloud,aufgaben}';
-- Wer die Widgets nie angepasst hat, steht noch auf dem alten Standard und
-- bekommt den neuen; eigene Auswahl und Reihenfolge bleiben unberührt.
UPDATE group_memberships
   SET hidden_sidebar_cards = '{mitglieder,cloud,aufgaben}'
 WHERE hidden_sidebar_cards = '{mitglieder}'
   AND widget_order = '{}';
