-- Mit der Friends-Community teilen: eine Einwilligung für Chat-Sharepics und
-- kopierte Social-Posts (Art. 6 Abs. 1 lit. a, Art. 9 Abs. 2 lit. a DSGVO).
-- NULL = noch nicht gefragt, false = abgelehnt bzw. widerrufen; der Zeitstempel
-- ist der Nachweis der letzten Entscheidung. Löst `sharepic_quality_consent` ab,
-- das zu den alten Bedingungen weiter gilt, bis die Person neu zustimmt.
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS friends_share_consent BOOLEAN;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS friends_share_consent_at TIMESTAMPTZ;

-- Ein kopierter Post je Nachricht (services/friendsCommunity/communityPosts.ts).
-- Fällt mit der Nachricht und mit dem Konto weg; nach 90 Tagen löscht ihn der Sweeper.
CREATE TABLE IF NOT EXISTS friend_community_posts (
    message_id UUID PRIMARY KEY REFERENCES chat_messages(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    recipe TEXT NOT NULL,
    locale TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_friend_community_posts_created
    ON friend_community_posts(created_at DESC, message_id DESC);
CREATE INDEX IF NOT EXISTS idx_friend_community_posts_user ON friend_community_posts(user_id);
