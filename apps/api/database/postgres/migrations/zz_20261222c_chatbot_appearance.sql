-- How a Chatbot looks: accent colour, label and side of the floating button, greeting bubble.
-- An empty object means the defaults (siteChatbotAppearanceSchema fills every field).
ALTER TABLE chatbots ADD COLUMN IF NOT EXISTS appearance JSONB NOT NULL DEFAULT '{}'::jsonb;
