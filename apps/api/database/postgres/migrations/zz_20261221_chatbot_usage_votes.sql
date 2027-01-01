-- Daumen unter den Antworten des Chatbots: nur Tageszähler, nie der Text und kein Bezug zur Frage.
ALTER TABLE chatbot_usage_daily ADD COLUMN IF NOT EXISTS helpful INTEGER NOT NULL DEFAULT 0;
ALTER TABLE chatbot_usage_daily ADD COLUMN IF NOT EXISTS not_helpful INTEGER NOT NULL DEFAULT 0;
