-- Grünerator Friends: Läufe merken sich, was sie gesehen haben, lernen aus
-- Rückmeldungen, warten nach Fehlern länger und lassen sich abschalten.
--
-- friend_runs.attempts  Versuche dieses Tages; ein Fehlschlag wartet
--                       15 min · 2^(attempts-1), höchstens 4 h, bis zum nächsten.
-- friend_runs.seen      URLs der Posts, die der Lauf dem Modell vorgelegt hat.
--                       Der nächste Lauf legt sie nicht noch einmal vor.
-- friend_runs.message_id  Die Nachricht, die der Lauf geschrieben hat.
-- friend_runs.feedback  👍/👎 der Person auf diese Nachricht.
--
-- friend_prefs: je Person und Friend, ob er sich von selbst meldet. Fehlt die
-- Zeile, meldet er sich. paused_reason sagt, wer abgeschaltet hat: die Person
-- ('user') oder die Fehlerbremse ('failures').
ALTER TABLE friend_runs ADD COLUMN IF NOT EXISTS attempts INTEGER NOT NULL DEFAULT 1;
ALTER TABLE friend_runs ADD COLUMN IF NOT EXISTS seen JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE friend_runs ADD COLUMN IF NOT EXISTS message_id UUID REFERENCES chat_messages(id) ON DELETE SET NULL;
ALTER TABLE friend_runs ADD COLUMN IF NOT EXISTS feedback TEXT CHECK (feedback IN ('positive', 'negative'));

CREATE INDEX IF NOT EXISTS idx_friend_runs_message ON friend_runs(message_id) WHERE message_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS friend_prefs (
    user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    friend_id TEXT NOT NULL,
    proactive BOOLEAN NOT NULL DEFAULT true,
    paused_reason TEXT CHECK (paused_reason IN ('user', 'failures')),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, friend_id)
);
