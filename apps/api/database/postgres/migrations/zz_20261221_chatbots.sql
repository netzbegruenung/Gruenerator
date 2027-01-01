-- Chatbots: ein Chatbot gehört einer Person und hängt höchstens an einer Website (services/sites/chatbot/).
-- Er antwortet Besucher*innen aus den Notebooks in `notebook_ids`, die `owner_user_id` dafür
-- freigegeben hat; diese Person zahlt auch. Erreichbar unter grsites.de/bot/<name>-<slug_suffix>,
-- eingebettet nur von den Domains in `embed_origins`. Einstellungen, kein Inhalt: hart gelöscht.

-- Die Vorgänger-Tabellen (ein Chatbot je Website) waren nie ausgeliefert, es gibt sie nur auf
-- Entwicklungs-Datenbanken: ersetzen, nicht übertragen.
DROP TABLE IF EXISTS site_chatbot_usage_daily;
DROP TABLE IF EXISTS site_chatbots;

CREATE TABLE IF NOT EXISTS chatbots (
    id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    owner_user_id  UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    slug_suffix    TEXT NOT NULL UNIQUE,
    -- Gesetzt: der Chatbot der Website (höchstens einer); leer: ein eigenständiger Chatbot.
    site_id        UUID UNIQUE REFERENCES user_sites(id) ON DELETE CASCADE,
    embed_origins  TEXT[] NOT NULL DEFAULT '{}',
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

CREATE INDEX IF NOT EXISTS chatbots_owner ON chatbots (owner_user_id);

-- Nur Zähler, nie Fragen. Ein Tag ist ein Kalendertag in Europe/Berlin. `owner_user_id` ist die
-- Person, die an diesem Tag zahlte; über sie läuft das Tageslimit aller ihrer Chatbots.
-- Bewusst ohne Fremdschlüssel auf `chatbots`: löscht jemand den Chatbot und legt einen neuen an,
-- bleiben die Zähler von heute stehen und die Tageslimits lassen sich so nicht zurücksetzen.
CREATE TABLE IF NOT EXISTS chatbot_usage_daily (
    chatbot_id     UUID NOT NULL,
    day            DATE NOT NULL,
    owner_user_id  UUID REFERENCES profiles(id) ON DELETE CASCADE,
    questions      INTEGER NOT NULL DEFAULT 0,
    unanswered     INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (chatbot_id, day)
);

CREATE INDEX IF NOT EXISTS chatbot_usage_owner_day ON chatbot_usage_daily (owner_user_id, day);
