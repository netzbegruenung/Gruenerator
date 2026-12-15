/**
 * `openlegaldata` (de.openlegaldata.io): Deutsche Rechtsdaten im Chat —
 * Gerichtsentscheidungen und Gesetzesabschnitte per Volltextsuche finden,
 * einzelne Entscheidungen/Gesetze im Volltext lesen, Zitierstrings validieren,
 * Gerichte suchen und den Zitiergraphen (wer zitiert wen) verfolgen.
 *
 * Nur Lesezugriff. Nur Deutschland (deutsche Rechtsdatenbank) — für de-AT
 * wird das Werkzeug nicht montiert (gleiche Sperre wie `bundestag`).
 *
 * Ergebnisse laufen über die Source-Registry wie die anderen Recherche-Werkzeuge
 * (`{ resultCount, sources }`), damit das Modell mit [N] zitieren kann.
 */
import { tool, type Tool } from 'ai';
import { z } from 'zod';

import type { ChatGraphState, SearchResult } from '../../../agents/langgraph/ChatGraph/types.js';
import {
  getCase,
  getCaseReferences,
  getCitingCases,
  getCitingCasesForLaw,
  getLaw,
  getLawReferences,
  listLawBooks,
  noteIfNoKey,
  searchCases,
  searchCourts,
  searchLaws,
  validateCitation,
  type OldCaseList,
  type OldCaseSearchResult,
  type OldCourt,
  type OldLawList,
  type OldLawSearchResult,
} from '../../../services/openlegaldata/index.js';
import { createLogger } from '../../../utils/logger.js';
import { type SourceRegistry } from '../services/agenticLoop/sourceRegistry.js';
import { lastUserText } from '../services/messageHelpers.js';

import { werkzeugFehler } from './toolFailure.js';

const log = createLogger('OpenLegalDataTool');

const SOURCE = 'openlegaldata';
const QUELLENANGABE = 'Open Legal Data (de.openlegaldata.io), MIT-Lizenz';
const PORTAL_URL = 'https://de.openlegaldata.io';

/** Maximale Trefferzahl pro Suche — hält die Antwort kompakt. */
const SEARCH_LIMIT = 10;
/** Zeichenkappe für die Registry-Snippets. */
const SNIPPET_CHARS = 3000;

interface Ctx {
  state: ChatGraphState;
  sourceRegistry: SourceRegistry;
}

// ── Hilfsfunktionen ────────────────────────────────────────────────────────

function caseTitle(c: { file_number: string | null; court: { name: string }; date: string | null; type: string | null }): string {
  const parts = [c.court?.name ?? 'Gericht', c.file_number ?? '', c.date ?? ''].filter(Boolean);
  const typ = c.type ? ` (${c.type})` : '';
  return `${parts.join(' · ')}${typ}`;
}

function lawTitle(l: { book_code: string; section: string; title: string }): string {
  return `${l.section} ${l.book_code} — ${l.title}`;
}

function caseToResult(c: OldCaseList | OldCaseSearchResult, i: number, snippet?: string): SearchResult {
  const content = [
    caseTitle(c),
    c.ecli ? `ECLI: ${c.ecli}` : null,
    snippet ? `Auszug: ${snippet}` : null,
  ].filter(Boolean).join('\n');
  return {
    source: SOURCE,
    title: caseTitle(c),
    content,
    url: `${PORTAL_URL}/cases/${c.id}/`,
    relevance: 1 - 0.03 * i,
  };
}

function lawToResult(l: OldLawList | OldLawSearchResult, i: number, snippet?: string): SearchResult {
  const content = [
    lawTitle(l),
    snippet ? `Auszug: ${snippet}` : null,
  ].filter(Boolean).join('\n');
  return {
    source: SOURCE,
    title: lawTitle(l),
    content,
    url: `${PORTAL_URL}/laws/${l.id}/`,
    relevance: 1 - 0.03 * i,
  };
}

function courtToResult(c: OldCourt, i: number): SearchResult {
  const content = [
    c.name,
    c.code ? `Code: ${c.code}` : null,
    c.jurisdiction ? `Gerichtsbarkeit: ${c.jurisdiction}` : null,
    c.level_of_appeal ? `Sachliche Zuständigkeit: ${c.level_of_appeal}` : null,
    c.homepage ? `Website: ${c.homepage}` : null,
  ].filter(Boolean).join('\n');
  return {
    source: SOURCE,
    title: c.name,
    content,
    url: `${PORTAL_URL}/courts/${c.id}/`,
    relevance: 1 - 0.03 * i,
  };
}

function extractSnippet(r: OldCaseSearchResult | OldLawSearchResult): string | undefined {
  if (r.highlights?.length) return r.highlights.join(' … ');
  if (r.snippet) return r.snippet;
  return undefined;
}

/** Fehler als werkzeugFehler — das Modell sieht Ursache + nächsten Schritt. */
function apiFehler(ursache: string, befund: string, naechsterSchritt: string) {
  return werkzeugFehler({ art: 'anbieter_ausfall', ursache, befund, naechsterSchritt });
}

// ── Tool ───────────────────────────────────────────────────────────────────

const aktionSchema = z.enum([
  'entscheidungen_suchen',
  'gesetze_suchen',
  'entscheidung_lesen',
  'gesetz_lesen',
  'zitierstring_pruefen',
  'gerichte_suchen',
  'gesetzbuecher',
  'referenzen',
  'zitierende_entscheidungen',
]);

export function makeOpenLegalDataTool(ctx: Ctx): Tool {
  const { state, sourceRegistry } = ctx;
  return tool({
    description: `Deutsche Rechtsdaten über Open Legal Data (de.openlegaldata.io): Gerichtsentscheidungen und Gesetzestexten (BGB, StGB, GG …) per Volltextsuche finden, einzelne Entscheidungen oder Gesetze im Volltext lesen, Zitierstrings (z. B. „§ 823 BGB“, „VI ZR 123/22“, ECLI) validieren, Gerichte suchen und den Zitiergraphen verfolgen (welche Fälle zitieren welches Gesetz). Nur Lesezugriff. Nur deutsches Recht.

AKTIONEN:
- \`entscheidungen_suchen\`: Volltextsuche in Gerichtsentscheidungen (Urteile, Beschlüsse). Filter: Gericht, Zeitraum, ECLI, Aktenzeichen, zitiertes Gesetz.
- \`gesetze_suchen\`: Volltextsuche in Gesetzesabschnitten (z. B. BGB, StGB). Filter: Gesetzesbuch (book_code), Zeitraum.
- \`entscheidung_lesen\`: Eine einzelne Entscheidung mit vollständigem Text (ID aus einer Suche).
- \`gesetz_lesen\`: Einen einzelnen Gesetzesabschnitt mit vollständigem Text (ID aus einer Suche).
- \`zitierstring_pruefen\`: Validiert einen Zitierstring und löst ihn auf (z. B. „§ 823 BGB" → Gesetzesabschnitt, „VI ZR 123/22" → Entscheidung).
- \`gerichte_suchen\`: Gerichte nach Name, Code oder Bundesland suchen.
- \`gesetzbuecher\`: Liste aller Gesetzesbücher (BGB, StGB, GG, ZPO …).
- \`referenzen\`: Welche Gesetze/Fälle zitiert eine Entscheidung oder ein Gesetz (Forward-References).
- \`zitierende_entscheidungen\`: Welche Entscheidungen zitieren ein Gesetz oder eine andere Entscheidung.

NUTZE WENN nach deutschem Recht, Gesetzen (§ …), Urteilen, Beschlüssen, ECLI oder Zitierweisen gefragt wird. Ergebnisse sind zitierbar ([N]). Nenne in der Antwort die Quelle: ${QUELLENANGABE}.

NICHT für österreichisches Recht (dafür web_search), nicht für Parlamentsdokumente (dafür bundestag/landtag), nicht für aktuelles Tagesgeschehen (dafür web_search/briefing_lesen).`,
    inputSchema: z.object({
      aktion: aktionSchema.describe('Was gemacht werden soll'),
      // ── Suche ──
      query: z.string().min(1).max(500).optional().describe(
        'Volltext-Suchbegriff (Lucene-Syntax wird unterstützt, z. B. "Schadensersatz AND elm"); bei entscheidungen_suchen/gesetze_suchen Pflicht'
      ),
      book_code: z.string().max(20).optional().describe(
        'Gesetzesbuch-Code für gesetze_suchen, z. B. "BGB", "StGB", "GG", "ZPO"'
      ),
      court: z.string().max(200).optional().describe(
        'Gerichtsname oder -slug für entscheidungen_suchen, z. B. "Bundesgerichtshof", "BGH"'
      ),
      file_number: z.string().max(100).optional().describe('Aktenzeichen, z. B. "VI ZR 123/22"'),
      ecli: z.string().max(255).optional().describe('ECLI, z. B. "ECLI:DE:BGH:2023:..."'),
      datum_von: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe('Startdatum (JJJJ-MM-TT)'),
      datum_bis: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe('Enddatum (JJJJ-MM-TT)'),
      zitiertes_gesetz: z.string().max(20).optional().describe(
        'Gesetzesbuch-Slug, das zitiert wird (z. B. "bgb"), für entscheidungen_suchen mit zitierter_gesetz_abschnitt'
      ),
      zitierter_abschnitt: z.string().max(20).optional().describe(
        'Abschnitts-Slug (z. B. "823"), erfordert zitiertes_gesetz'
      ),
      sortierung: z.enum(['relevance', 'date', 'most_cited']).optional().describe(
        "Sortierung: 'relevance' (Standard), 'date' (neueste zuerst), 'most_cited' (meistzitiert)"
      ),
      mit_volltext: z.boolean().optional().describe(
        'true, wenn der vollständige Text der Treffer zurückgegeben werden soll (statt nur Snippets) — nur bei wenigen Treffern sinnvoll'
      ),
      limit: z.number().int().min(1).max(20).optional().describe(`Max. Treffer (Standard ${SEARCH_LIMIT})`),
      // ── Lesen ──
      id: z.number().int().min(1).optional().describe(
        'Numerische ID einer Entscheidung (entscheidung_lesen, referenzen) oder eines Gesetzes (gesetz_lesen, referenzen, zitierende_entscheidungen)'
      ),
      typ: z.enum(['case', 'law']).optional().describe(
        'Ob die ID eine Entscheidung (case) oder ein Gesetz (law) ist — für referenzen und zitierende_entscheidungen Pflicht'
      ),
      // ── Zitierstring ──
      zitierstring: z.string().min(1).max(500).optional().describe(
        'Freier deutscher Zitierstring, z. B. "§ 823 BGB", "VI ZR 123/22", "ECLI:DE:BGH:2023:..."'
      ),
      zitierstring_typ: z.enum(['auto', 'file_number', 'ecli', 'law_reference']).optional().describe(
        "Typ-Hinweis für zitierstring_pruefen; 'auto' (Standard) erkennt den Typ automatisch"
      ),
      // ── Gerichte ──
      gerichts_suche: z.string().min(1).max(200).optional().describe(
        'Suchbegriff für gerichte_suchen (Name, Alias oder Code des Gerichts)'
      ),
      bundesland: z.string().max(50).optional().describe('Bundesland-Slug für gerichte_suchen, z. B. "bayern", "berlin"'),
    }),
    execute: async (input) => {
      if (state.userLocale === 'de-AT') {
        return {
          resultCount: 0,
          sources: '',
          error: 'Open Legal Data (de.openlegaldata.io) enthält nur deutsches Recht. Für österreichisches Recht nutze web_search.',
        };
      }
      noteIfNoKey();
      const userText = state.lastUserTextNoMentions ?? (state.messages ? lastUserText(state.messages) : null) ?? '';
      try {
        switch (input.aktion) {
          case 'entscheidungen_suchen': {
            if (!input.query) return { resultCount: 0, sources: '', ...werkzeugFehler({ art: 'ungueltige_eingabe', ursache: 'Für entscheidungen_suchen fehlt der Suchbegriff (query)', naechsterSchritt: 'query mit dem Volltext-Suchbegriff setzen' }) };
            const res = await searchCases({
              text: input.query,
              start_date: input.datum_von,
              end_date: input.datum_bis,
              order_by: input.sortierung ?? 'relevance',
              return_text: input.mit_volltext === true,
              court: input.court,
              cited_law_book: input.zitiertes_gesetz,
              cited_law_section: input.zitierter_abschnitt,
              page_size: input.limit ?? SEARCH_LIMIT,
            });
            if (res.results.length === 0) {
              return {
                resultCount: 0,
                sources: '',
                hinweis: `Keine Gerichtsentscheidungen zu „${input.query}“ gefunden.`,
                quelle: QUELLENANGABE,
              };
            }
            const results = res.results.map((r, i) => caseToResult(r, i, extractSnippet(r)));
            const sources = sourceRegistry.register(results, { snippetChars: SNIPPET_CHARS });
            return {
              resultCount: results.length,
              sources: sources ?? '',
              ...(res.count > results.length ? { gesamt: res.count } : {}),
              hinweis: `Volltextsuche in Gerichtsentscheidungen. Für den vollständigen Text einer Entscheidung \`entscheidung_lesen\` mit der ID aufrufen. Quelle: ${QUELLENANGABE}.`,
              quelle: QUELLENANGABE,
            };
          }

          case 'gesetze_suchen': {
            if (!input.query) return { resultCount: 0, sources: '', ...werkzeugFehler({ art: 'ungueltige_eingabe', ursache: 'Für gesetze_suchen fehlt der Suchbegriff (query)', naechsterSchritt: 'query mit dem Volltext-Suchbegriff setzen' }) };
            const res = await searchLaws({
              text: input.query,
              book_code: input.book_code,
              start_date: input.datum_von,
              end_date: input.datum_bis,
              order_by: input.sortierung ?? 'relevance',
              return_text: input.mit_volltext === true,
              page_size: input.limit ?? SEARCH_LIMIT,
            });
            if (res.results.length === 0) {
              return {
                resultCount: 0,
                sources: '',
                hinweis: `Keine Gesetzesabschnitte zu „${input.query}“${input.book_code ? ` in ${input.book_code}` : ''} gefunden.`,
                quelle: QUELLENANGABE,
              };
            }
            const results = res.results.map((r, i) => lawToResult(r, i, extractSnippet(r)));
            const sources = sourceRegistry.register(results, { snippetChars: SNIPPET_CHARS });
            return {
              resultCount: results.length,
              sources: sources ?? '',
              ...(res.count > results.length ? { gesamt: res.count } : {}),
              hinweis: `Volltextsuche in Gesetzestexten. Für den vollständigen Text eines Abschnitts \`gesetz_lesen\` mit der ID aufrufen. Quelle: ${QUELLENANGABE}.`,
              quelle: QUELLENANGABE,
            };
          }

          case 'entscheidung_lesen': {
            if (input.id == null) return { resultCount: 0, sources: '', ...werkzeugFehler({ art: 'ungueltige_eingabe', ursache: 'Für entscheidung_lesen fehlt die ID', naechsterSchritt: 'id mit der numerischen ID aus einer entscheidungen_suchen-Antwort setzen' }) };
            const c = await getCase(input.id);
            const result: SearchResult = {
              source: SOURCE,
              title: caseTitle(c),
              content: c.content,
              url: `${PORTAL_URL}/cases/${c.id}/`,
              relevance: 1,
            };
            const sources = sourceRegistry.register([result], { snippetChars: 12000 });
            return {
              resultCount: 1,
              sources: sources ?? '',
              hinweis: `Volltext der Entscheidung. Quelle: ${QUELLENANGABE}.`,
              quelle: QUELLENANGABE,
            };
          }

          case 'gesetz_lesen': {
            if (input.id == null) return { resultCount: 0, sources: '', ...werkzeugFehler({ art: 'ungueltige_eingabe', ursache: 'Für gesetz_lesen fehlt die ID', naechsterSchritt: 'id mit der numerischen ID aus einer gesetze_suchen-Antwort setzen' }) };
            const l = await getLaw(input.id);
            const result: SearchResult = {
              source: SOURCE,
              title: lawTitle(l),
              content: l.content,
              url: `${PORTAL_URL}/laws/${l.id}/`,
              relevance: 1,
            };
            const sources = sourceRegistry.register([result], { snippetChars: 12000 });
            return {
              resultCount: 1,
              sources: sources ?? '',
              hinweis: `Volltext des Gesetzesabschnitts. Quelle: ${QUELLENANGABE}.`,
              quelle: QUELLENANGABE,
            };
          }

          case 'zitierstring_pruefen': {
            if (!input.zitierstring) return { resultCount: 0, sources: '', ...werkzeugFehler({ art: 'ungueltige_eingabe', ursache: 'Für zitierstring_pruefen fehlt der Zitierstring', naechsterSchritt: 'zitierstring mit dem zu prüfenden Zitat setzen, z. B. "§ 823 BGB"' }) };
            const v = await validateCitation(input.zitierstring, input.zitierstring_typ ?? 'auto');
            const content = JSON.stringify(v, null, 2);
            const results: SearchResult[] = [{
              source: SOURCE,
              title: `Zitierprüfung: ${input.zitierstring}`,
              content,
              url: PORTAL_URL,
              relevance: 1,
            }];
            const sources = sourceRegistry.register(results, { snippetChars: 4000 });
            return {
              resultCount: 1,
              sources: sources ?? '',
              validierung: v,
              hinweis: v.found
                ? `Zitierstring „${input.zitierstring}“ gefunden (Typ: ${v.citation_type ?? v.type ?? 'unbekannt'}).`
                : `Zitierstring „${input.zitierstring}“ wurde nicht gefunden.${v.message ? ` ${v.message}` : ''}`,
              quelle: QUELLENANGABE,
            };
          }

          case 'gerichte_suchen': {
            const q = input.gerichts_suche ?? input.query;
            if (!q) return { resultCount: 0, sources: '', ...werkzeugFehler({ art: 'ungueltige_eingabe', ursache: 'Für gerichte_suchen fehlt der Suchbegriff', naechsterSchritt: 'gerichts_suche mit Name/Code des Gerichts setzen' }) };
            const res = await searchCourts({
              search: q,
              state_slug: input.bundesland,
              page_size: input.limit ?? SEARCH_LIMIT,
            });
            if (res.results.length === 0) {
              return { resultCount: 0, sources: '', hinweis: `Keine Gerichte zu „${q}“ gefunden.`, quelle: QUELLENANGABE };
            }
            const results = res.results.map((c, i) => courtToResult(c, i));
            const sources = sourceRegistry.register(results, { snippetChars: SNIPPET_CHARS });
            return {
              resultCount: results.length,
              sources: sources ?? '',
              ...(res.count > results.length ? { gesamt: res.count } : {}),
              hinweis: `Gerichtssuche. Quelle: ${QUELLENANGABE}.`,
              quelle: QUELLENANGABE,
            };
          }

          case 'gesetzbuecher': {
            const res = await listLawBooks();
            if (res.results.length === 0) {
              return { resultCount: 0, sources: '', hinweis: 'Keine Gesetzesbücher gefunden.', quelle: QUELLENANGABE };
            }
            const results: SearchResult[] = res.results.map((b, i) => ({
              source: SOURCE,
              title: `${b.code} — ${b.title ?? ''}`,
              content: `Gesetzesbuch: ${b.code}\nTitel: ${b.title ?? '—'}\nRevision: ${b.revision_date}${b.latest ? ' (aktuell)' : ''}`,
              url: `${PORTAL_URL}/law_books/${b.id}/`,
              relevance: 1 - 0.01 * i,
            }));
            const sources = sourceRegistry.register(results, { snippetChars: 1000 });
            return {
              resultCount: results.length,
              sources: sources ?? '',
              hinweis: `Alle Gesetzesbücher (aktuelle Revisionen). Für Abschnitte eines Buchs: gesetze_suchen mit book_code. Quelle: ${QUELLENANGABE}.`,
              quelle: QUELLENANGABE,
            };
          }

          case 'referenzen': {
            if (input.id == null || !input.typ) return { resultCount: 0, sources: '', ...werkzeugFehler({ art: 'ungueltige_eingabe', ursache: 'Für referenzen fehlen id und/oder typ', naechsterSchritt: 'id und typ (case|law) setzen — die ID stammt aus einer Suche' }) };
            const refs = input.typ === 'case'
              ? await getCaseReferences(input.id)
              : await getLawReferences(input.id);
            const content = JSON.stringify(refs, null, 2);
            const title = input.typ === 'case'
              ? `Referenzen der Entscheidung #${input.id} (${refs.case_file_number ?? ''})`
              : `Referenzen des Gesetzes #${input.id} (${refs.law_section ?? ''})`;
            const results: SearchResult[] = [{
              source: SOURCE,
              title,
              content,
              url: input.typ === 'case' ? `${PORTAL_URL}/cases/${input.id}/` : `${PORTAL_URL}/laws/${input.id}/`,
              relevance: 1,
            }];
            const sources = sourceRegistry.register(results, { snippetChars: 6000 });
            return {
              resultCount: 1,
              sources: sources ?? '',
              referenzen: refs,
              hinweis: `${refs.total_law_references ?? 0} Gesetzes- und ${refs.total_case_references ?? 0} Fall-Referenzen. Quelle: ${QUELLENANGABE}.`,
              quelle: QUELLENANGABE,
            };
          }

          case 'zitierende_entscheidungen': {
            if (input.id == null || !input.typ) return { resultCount: 0, sources: '', ...werkzeugFehler({ art: 'ungueltige_eingabe', ursache: 'Für zitierende_entscheidungen fehlen id und/oder typ', naechsterSchritt: 'id und typ (case|law) setzen' }) };
            const cases = input.typ === 'case'
              ? await getCitingCases(input.id)
              : await getCitingCasesForLaw(input.id);
            if (cases.length === 0) {
              return {
                resultCount: 0,
                sources: '',
                hinweis: `Keine zitierenden Entscheidungen gefunden (${input.typ} #${input.id}).`,
                quelle: QUELLENANGABE,
              };
            }
            const results = cases.map((c, i) => caseToResult(c, i));
            const sources = sourceRegistry.register(results, { snippetChars: SNIPPET_CHARS });
            return {
              resultCount: results.length,
              sources: sources ?? '',
              hinweis: `${results.length} Entscheidung(en) zitieren ${input.typ === 'case' ? 'diese Entscheidung' : 'diesen Gesetzesabschnitt'}. Quelle: ${QUELLENANGABE}.`,
              quelle: QUELLENANGABE,
            };
          }

          default:
            return {
              resultCount: 0,
              sources: '',
              ...werkzeugFehler({
                art: 'ungueltige_eingabe',
                ursache: `Unbekannte Aktion „${String(input.aktion)}“`,
                naechsterSchritt: 'Eine der dokumentierten Aktionen verwenden',
              }),
            };
        }
      } catch (error) {
        const err = error as Error & { status?: number };
        log.warn(`[openlegaldata] ${input.aktion}: ${err.message}`);
        if (err.status === 404) {
          return {
            resultCount: 0,
            sources: '',
            ...werkzeugFehler({
              art: 'nicht_gefunden',
              ursache: `Die angefragte Ressource gibt es bei Open Legal Data nicht (HTTP 404)`,
              befund: `Aktion: ${input.aktion}${input.id != null ? `, ID: ${input.id}` : ''}`,
              naechsterSchritt: 'ID prüfen oder zuerst per Suche die richtige ID ermitteln',
            }),
          };
        }
        if (err.status === 401 || err.status === 403) {
          return {
            resultCount: 0,
            sources: '',
            ...werkzeugFehler({
              art: 'keine_berechtigung',
              ursache: 'Open Legal Data hat den Zugriff abgelehnt (HTTP ' + (err.status ?? '?') + ')',
              befund: err.message.slice(0, 200),
              naechsterSchritt: 'Ohne gültigen API-Key sind manche Endpunkte eingeschränkt; anon yme Volltextsuche bleibt nutzbar',
            }),
          };
        }
        return {
          resultCount: 0,
          sources: '',
          ...apiFehler(
            'Open Legal Data ist gerade nicht erreichbar',
            err.message.slice(0, 200),
            'Einmal erneut versuchen; wenn es öfter fehlschlägt, web_search als Alternative nutzen'
          ),
        };
      }
    },
  });
}
