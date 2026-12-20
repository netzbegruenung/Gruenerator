-- Sites: ein Chatbot je Website (services/sites/chatbot/). Er antwortet Besucher*innen aus den
-- Notebooks in `notebook_ids`, die `owner_user_id` dafür freigegeben hat; diese Person zahlt auch.
-- Fällt sie weg (Kontolöschung), bleibt die Zeile stehen und der Chatbot antwortet nicht mehr.
-- Einstellungen, kein Inhalt: hart gelöscht, kein Papierkorb.
CREATE TABLE IF NOT EXISTS site_chatbots (
    site_id        UUID PRIMARY KEY REFERENCES user_sites(id) ON DELETE CASCADE,
    owner_user_id  UUID REFERENCES profiles(id) ON DELETE SET NULL,
    enabled        BOOLEAN NOT NULL DEFAULT false,
    name           TEXT NOT NULL,
    greeting       TEXT NOT NULL DEFAULT '',
    suggestions    JSONB NOT NULL DEFAULT '[]'::jsonb,
    voice          TEXT NOT NULL DEFAULT 'assistant' CHECK (voice IN ('assistant', 'first_person')),
    model          TEXT NOT NULL DEFAULT 'gemma_balanced'
                   CHECK (model IN ('gemma_balanced', 'gemma_eco', 'mistral_nano', 'bienenelfe')),
    instructions   TEXT NOT NULL DEFAULT '',
    notebook_ids   TEXT[] NOT NULL DEFAULT '{}',
    show_launcher  BOOLEAN NOT NULL DEFAULT true,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS site_chatbots_owner ON site_chatbots (owner_user_id);

-- Nur Zähler, nie Fragen. Ein Tag ist ein Kalendertag in Europe/Berlin. `owner_user_id` ist die
-- Person, die an diesem Tag zahlte; über sie läuft das Tageslimit aller ihrer Chatbots.
CREATE TABLE IF NOT EXISTS site_chatbot_usage_daily (
    site_id        UUID NOT NULL REFERENCES user_sites(id) ON DELETE CASCADE,
    day            DATE NOT NULL,
    owner_user_id  UUID REFERENCES profiles(id) ON DELETE SET NULL,
    questions      INTEGER NOT NULL DEFAULT 0,
    unanswered     INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (site_id, day)
);

CREATE INDEX IF NOT EXISTS site_chatbot_usage_owner_day
    ON site_chatbot_usage_daily (owner_user_id, day);
