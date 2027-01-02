/**
 * Every chat intent the backend classifier can emit, without zod, so the web's
 * boot path can read the list (#5891). `searchIntentSchema`
 * (schemas/chatStreamEvents.ts) is the wire enum over it. Adding an intent here
 * is the ONE place; both sides pick it up type-safely.
 */
export const SEARCH_INTENT_IDS = [
  'research',
  'compare',
  'search',
  'web',
  'scrape_url',
  'examples',
  'pressemitteilung_examples',
  'abgeordnetenwatch',
  'bundestag',
  'abgeordnetenhaus',
  // Antragsgrün GRÜNE NRW (`@antragsgruennrw`): Parteitagsanträge aus Index + Live-API.
  'antragsgruen',
  // EXPERIMENTAL first-party system MCP sources (Deutsche Bahn / Open-Meteo /
  // ARD-Tagesschau) — built-in like bundestag, active only when the matching
  // SYSTEM_MCP_*_URL env is set (see apps/api services/mcp/connectorAdapters.ts).
  'bahn',
  // Umbrella travel intent — mounts bahn + hotel (trivago) + wetter together.
  'reise',
  'hotel',
  // Wahlumfragen (Sonntagsfrage via PolitPro + Meinungsbild) — native domain tool.
  'umfragen',
  // Grünerator-Bedienung: Anleitungen aus der Doku (doku.gruenerator.eu) —
  // native domain tool over a generated, in-process index.
  'hilfe',
  'wetter',
  'news',
  'image',
  'image_edit',
  'sharepic',
  'social_post',
  'summary',
  'chart',
  'compute',
  'artifact',
  'save_as_doc',
  'modify_doc',
  'edit_current_doc',
  'edit_current_board',
  'modify_board',
  'share_doc',
  'create_sheet',
  // Follow-up edit on an already-created sheet (Tier 2.7 lastToolContext
  // pickup) — plans typed ops via the same planner the in-editor AI assistant
  // uses, distinct from create_sheet.
  'edit_sheet',
  'create_presentation',
  // Finished, downloadable CI-styled PDF (optionally with Grünen letterhead).
  'create_pdf',
  // Erklärseite in einfacher Sprache mit bis zu drei Erklärbildern (Explainable).
  'create_explainable',
  // EXPERIMENTAL: set up a recurring "Wiederkehrende Aufgabe" (agent runs on a schedule).
  'create_recurring_task',
  'chat_history',
  'mcp',
  // Writing whose substance the user already supplied: pasted material, an
  // attachment, an open document, an edit of existing text, or pure wordcraft
  // with nothing to look up. The narrow half of what `direct` used to mean.
  'produktion',
  // DEPRECATED as a classifier verdict since 2026-07-31 — the residual moved to
  // `agentic` and the supplied-substance half to `produktion`. Still emitted by
  // the parser's garbage fallback and by the heuristic's internal hint, and
  // still READ everywhere: persisted `metadata.intent` and shipped mobile
  // binaries speak it. Do not remove.
  'direct',
  // Pure greeting / thanks / small-talk, decided by a deterministic gate before
  // any LLM runs. Split out of `direct` so the residual and the greeting stop
  // sharing one name: a greeting can never carry sources, never enter the tool
  // loop and never needs reasoning, while a `direct` turn may do all three.
  'greeting',
  // Loop demotion: low-confidence toolable turns skip the LLM classifier and
  // let the agentic loop's model pick the tools itself.
  'agentic',
] as const;
