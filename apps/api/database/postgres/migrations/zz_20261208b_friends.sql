-- Grünerator Friends: spezialisierte, dauerhafte Chats, die sich von sich aus melden.
--
-- `chat_threads.friend_id` bindet einen Thread an einen Friend (Registry-Id aus
-- `friendIdSchema`, z. B. 'social'). Je Person und Friend gibt es genau einen
-- lebenden Thread — der partielle Unique-Index gilt nur unter lebenden Zeilen,
-- wie alle Unique-Keys seit dem Papierkorb.
--
-- `friend_runs` ist der Ledger der proaktiven Läufe: eine Zeile je Person,
-- Friend und Kalendertag (Europe/Berlin). Der Primärschlüssel ist der Claim,
-- auch über Cluster-Worker. `outcome` sagt, was der Lauf entschied, `reason`
-- warum — die Zeilen sind zugleich die „Aktivität", die der Thread zeigt.
-- Kein Papierkorb: die Zeile ist kein Inhalt.
ALTER TABLE chat_threads ADD COLUMN IF NOT EXISTS friend_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_chat_threads_user_friend
  ON chat_threads(user_id, friend_id)
  WHERE friend_id IS NOT NULL AND deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS friend_runs (
    user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    friend_id TEXT NOT NULL,
    day DATE NOT NULL,
    outcome TEXT NOT NULL DEFAULT 'pending' CHECK (outcome IN ('pending', 'posted', 'silent', 'failed')),
    reason TEXT,
    refs JSONB NOT NULL DEFAULT '[]'::jsonb,
    thread_id UUID REFERENCES chat_threads(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, friend_id, day)
);
