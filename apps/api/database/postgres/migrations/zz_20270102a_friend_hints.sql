-- Hinweise eines Friends: eigene Nachrichten zu einem einzelnen Fund, neben dem
-- Briefing.
--
-- Eigener Ledger, weil `friend_runs` genau eine Zeile je Person, Friend und Tag
-- hat (das Briefing), ein Lauf aber mehrere Hinweise schreiben kann. Der Index
-- über den Schlüssel des Funds ist bewusst nicht eindeutig: ob ein Fund schon
-- dran war, entscheidet der Code über die jüngste Zeile — manche Arten kommen
-- nach einer Frist wieder. Gegen doppeltes Schreiben schützt der Tages-Claim in
-- `friend_runs`, unter dem der Lauf steht.
CREATE TABLE IF NOT EXISTS friend_hints (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    friend_id TEXT NOT NULL,
    key TEXT NOT NULL,
    kind TEXT NOT NULL,
    day DATE NOT NULL,
    outcome TEXT NOT NULL CHECK (outcome IN ('posted', 'silent')),
    reason TEXT,
    message_id UUID REFERENCES chat_messages(id) ON DELETE SET NULL,
    feedback TEXT CHECK (feedback IN ('positive', 'negative')),
    opened_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_friend_hints_key ON friend_hints(user_id, friend_id, key, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_friend_hints_message ON friend_hints(message_id) WHERE message_id IS NOT NULL;
