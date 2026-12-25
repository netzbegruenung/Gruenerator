-- Kontakt-Knopf des Chatbots: https-Link oder mailto:, normalisiert (normalizeChatbotContact).
-- Leer: beim Chatbot einer Website die E-Mail-Adresse der Website, sonst kein Knopf.
ALTER TABLE chatbots ADD COLUMN IF NOT EXISTS contact_url TEXT NOT NULL DEFAULT '';
