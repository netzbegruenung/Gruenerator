-- Der Chat der KI-Seitenleiste im Sites-Editor: ein Thread je Person und Website.
-- Je Person, damit „Zurücknehmen“ und Verlauf niemandem sonst gehören; NULL für
-- jeden anderen Thread, deshalb partiell. Gelöscht wird er hart (wie ein
-- Doc-Thread), also ohne `deleted_at` im Index.

ALTER TABLE chat_threads ADD COLUMN IF NOT EXISTS site_id UUID;

CREATE UNIQUE INDEX IF NOT EXISTS uq_chat_threads_site_user
  ON chat_threads(site_id, user_id)
  WHERE site_id IS NOT NULL;
