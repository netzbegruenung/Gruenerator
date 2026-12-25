-- Erste MCP-Verbindung je Person, für die Admin-Statistik
-- (services/usage/adminContentStats.ts: `mcp_connections`, `mcp_signups`).
--
-- Eine Verbindung hinterlässt eine Zustimmung (`ba_oauth_consents`) und Tokens.
-- Zustimmungen aus Better Auth 1.6 wurden am 24.09.2026 nicht übernommen, die
-- Refresh-Tokens schon (zz_20260924_mcp_oauth_provider_v17_tables.sql) — deshalb
-- zählt das früheste der drei Ereignisse.
--
-- `provider` gruppiert den frei gewählten Namen der dynamischen Registrierung.
-- Die Werte stehen in apps/web/src/features/admin/tabs/StatisticsTab.tsx
-- (SUBTYPE_LABELS); ein neuer Wert braucht dort ein Label.
CREATE OR REPLACE VIEW mcp_first_connections AS
WITH events AS (
    SELECT user_id, client_id, created_at FROM ba_oauth_consents WHERE user_id IS NOT NULL
    UNION ALL
    SELECT user_id, client_id, created_at FROM ba_oauth_refresh_tokens
    UNION ALL
    SELECT user_id, client_id, created_at FROM ba_oauth_access_tokens WHERE user_id IS NOT NULL
)
SELECT DISTINCT ON (e.user_id)
       e.user_id,
       e.created_at AS connected_at,
       CASE
           -- Das Excel-Add-in fragt als einziger Client den Modellzugriff an.
           WHEN 'chat:completions' = ANY (coalesce(c.scopes, '{}')) THEN 'excel'
           WHEN k.label LIKE '%claude%' OR k.label LIKE '%anthropic%' THEN 'claude'
           WHEN k.label LIKE '%chatgpt%' OR k.label LIKE '%openai%' THEN 'chatgpt'
           WHEN k.label LIKE '%cursor%' THEN 'cursor'
           WHEN k.label LIKE '%visual studio code%' OR k.label LIKE '%vscode%' OR k.label LIKE '%copilot%' THEN 'vscode'
           WHEN k.label LIKE '%le chat%' OR k.label LIKE '%mistral%' THEN 'lechat'
           ELSE 'sonstige'
       END AS provider
  FROM events e
  JOIN ba_oauth_clients c ON c.client_id = e.client_id
  CROSS JOIN LATERAL (
      SELECT lower(concat_ws(' ', c.name, c.software_id, array_to_string(c.redirect_uris, ' '))) AS label
  ) k
 ORDER BY e.user_id, e.created_at;
