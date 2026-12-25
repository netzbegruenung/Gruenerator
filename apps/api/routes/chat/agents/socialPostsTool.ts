/**
 * `social_posts_lesen`: Posts der Grünen chronologisch lesen — „was kam diese
 * Woche", „was hat @gruenebundestag im März gepostet", „was kam heute vor einem
 * Jahr". Gemountet nur im Thread des Social-Media-Friends (Grünerator Friends);
 * die semantische Suche nach Beispielen bleibt `gruenerator_examples_search`.
 *
 * Mit `eigene: true` liest es stattdessen die Posts, die die Person aus ihrem
 * eigenen Instagram-Export importiert hat (`ownSocialPosts.ts`), samt Überblick
 * (Umfang, Posts je Monat, Kennzahlen des Exports). Ohne Zeitraum dann alle,
 * neueste zuerst — für die Auswertung zählt der ganze Bestand, nicht die Woche.
 *
 * Datum, Konto und Link kommen aus der Nutzlast und gehen mit URL ins
 * Quellenregister — das Antwortmodell zitiert sie, es erfindet sie nicht.
 */
import { tool, type Tool } from 'ai';
import { z } from 'zod';

import { berlinDay } from '../../../services/briefing/time.js';
import {
  readOwnSocialOverview,
  readOwnSocialPosts,
  type OwnSocialOverview,
} from '../../../services/friends/ownSocialPosts.js';
import {
  anniversaryWindow,
  readSocialPosts,
  type SocialPost,
} from '../../../services/friends/socialPosts.js';
import { createLogger } from '../../../utils/logger.js';
import { type SourceRegistry } from '../services/agenticLoop/sourceRegistry.js';

import { leeresErgebnis, werkzeugFehler } from './toolFailure.js';

import type { ChatGraphState, SearchResult } from '../../../agents/langgraph/ChatGraph/types.js';

const log = createLogger('SocialPostsLesen');

const STANDARD_TAGE = 7;
const MAX_TAGE = 400;
const STANDARD_ANZAHL = 15;
const MAX_ANZAHL = 40;
const TEXT_ZEICHEN = 500;

const ISO_TAG = /^\d{4}-\d{2}-\d{2}$/;

const inputSchema = z.object({
  eigene: z
    .boolean()
    .optional()
    .describe(
      'true: die eigenen Posts der Person aus ihrem importierten Instagram-Export, samt Überblick und Kennzahlen. Ohne von/bis: alle, neueste zuerst. konto, landesverband und land gelten dann nicht.'
    ),
  vor_einem_jahr: z
    .boolean()
    .optional()
    .describe('true: die Posts von heute vor einem Jahr (±1 Tag). Schlägt von/bis.'),
  von: z
    .string()
    .regex(ISO_TAG)
    .optional()
    .describe('Erster Tag (JJJJ-MM-TT). Ohne: die letzten 7 Tage.'),
  bis: z.string().regex(ISO_TAG).optional().describe('Letzter Tag (JJJJ-MM-TT), einschließlich.'),
  plattform: z.enum(['instagram', 'facebook']).optional(),
  konto: z
    .string()
    .optional()
    .describe('Handle ohne @, z. B. "die_gruenen" oder "gruenebundestag"'),
  landesverband: z
    .string()
    .optional()
    .describe('LV-Kürzel wie "BE", "NRW", "BY" — nur deutsche Landesverbände'),
  land: z.enum(['DE', 'AT']).optional().describe('Ohne: das Land der Person'),
  anzahl: z.number().int().min(1).max(MAX_ANZAHL).optional(),
});

type Eingabe = z.infer<typeof inputSchema>;

function nextDay(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

export function zeitraum(eingabe: Eingabe, heute: string): { since: string; until: string | null } {
  if (eingabe.vor_einem_jahr) return anniversaryWindow(heute);
  const bis = eingabe.bis ? nextDay(eingabe.bis) : null;
  if (eingabe.von) return { since: eingabe.von, until: bis };
  const start = new Date(`${eingabe.bis ?? heute}T00:00:00Z`);
  start.setUTCDate(start.getUTCDate() - STANDARD_TAGE);
  return { since: start.toISOString().slice(0, 10), until: bis };
}

function zeile(p: SocialPost) {
  return {
    datum: p.publishedAt.slice(0, 10),
    plattform: p.platform,
    konto: p.account,
    art: p.accountKind,
    landesverband: p.landesverband,
    url: p.url,
    text: p.text.slice(0, TEXT_ZEICHEN),
  };
}

const ART: Record<string, string> = { post: 'Post', reel: 'Reel', story: 'Story' };

function ueberblick(o: OwnSocialOverview) {
  return {
    posts_gesamt: o.total,
    erster: o.oldest?.slice(0, 10) ?? null,
    letzter: o.newest?.slice(0, 10) ?? null,
    je_art: o.byKind,
    je_monat: o.byMonth,
    // Summen der Plattform über ihr eigenes Zeitfenster (meist die letzten 90 Tage),
    // Beschriftungen in der Sprache des Kontos.
    kennzahlen: o.insights.map((i) => ({ datei: i.file, werte: i.entries })),
  };
}

async function eigenePosts(
  eingabe: Eingabe,
  userId: string | undefined,
  heute: string,
  sourceRegistry: SourceRegistry
) {
  if (!userId) {
    return {
      resultCount: 0,
      sources: '',
      ...werkzeugFehler({
        art: 'nicht_verfuegbar',
        ursache: 'Ohne Anmeldung gibt es keine eigenen Posts',
      }),
    };
  }
  const zeit = eingabe.vor_einem_jahr
    ? anniversaryWindow(heute)
    : { since: eingabe.von ?? null, until: eingabe.bis ? nextDay(eingabe.bis) : null };
  const filter = eingabe.vor_einem_jahr
    ? 'eigene, heute vor einem Jahr'
    : `eigene, ${zeit.since ?? 'alle'} bis ${eingabe.bis ?? 'heute'}`;
  let overview: OwnSocialOverview | null;
  let posts: Awaited<ReturnType<typeof readOwnSocialPosts>>;
  try {
    [overview, posts] = await Promise.all([
      readOwnSocialOverview(userId),
      readOwnSocialPosts(userId, { ...zeit, limit: eingabe.anzahl ?? STANDARD_ANZAHL }),
    ]);
  } catch (error) {
    log.warn(`[social_posts_lesen] eigene nicht lesbar: ${(error as Error).message}`);
    return {
      resultCount: 0,
      sources: '',
      ...werkzeugFehler({
        art: 'nicht_verfuegbar',
        ursache: 'Die eigenen Posts sind gerade nicht lesbar',
        naechsterSchritt: 'Sag offen, dass der Abruf nicht lief',
      }),
    };
  }
  if (!overview) {
    return {
      ...leeresErgebnis({
        filter,
        hinweis:
          'Die Person hat noch keinen Instagram-Export importiert. Das geht in den Einstellungen unter „Grünerator Friends" → „Instagram-Export" (in Instagram: Kontenübersicht → Deine Informationen und Berechtigungen → Deine Informationen exportieren, Format JSON).',
      }),
      sources: '',
    };
  }
  const quellen: SearchResult[] = posts.map((p) => ({
    source: 'social',
    title: `Dein Instagram · ${ART[p.kind]} · ${p.publishedAt.slice(0, 10)}`,
    content: p.caption || '(ohne Text)',
  }));
  const sources = sourceRegistry.register(quellen, { snippetChars: TEXT_ZEICHEN });
  return {
    resultCount: posts.length,
    filter,
    ueberblick: ueberblick(overview),
    results: posts.map((p) => ({
      datum: p.publishedAt.slice(0, 10),
      art: ART[p.kind],
      bilder: p.mediaCount,
      text: p.caption.slice(0, TEXT_ZEICHEN),
    })),
    sources,
  };
}

export function makeSocialPostsTool(deps: {
  state: ChatGraphState;
  sourceRegistry: SourceRegistry;
}): Tool {
  const { state, sourceRegistry } = deps;
  const isAT = state.userLocale === 'de-AT';
  return tool({
    description:
      'Liest Instagram- und Facebook-Posts der Grünen (Bund, Bundestagsfraktion, Landesverbände, Spitzenpersonen; Österreich: Bund und Landesorganisationen) nach Datum, neueste zuerst. Für „was wurde diese Woche/im März gepostet", „was hat Konto X gepostet" und „was kam heute vor einem Jahr" (vor_einem_jahr: true). Mit eigene: true die eigenen Posts der Person aus ihrem Instagram-Export — für „wie poste ich", „was lief bei mir", „wie oft poste ich". Für Stil-Beispiele zu einem Thema nimm gruenerator_examples_search.',
    inputSchema,
    execute: async (eingabe) => {
      const heute = berlinDay(new Date());
      if (eingabe.eigene)
        return eigenePosts(eingabe, state.agentConfig?.userId, heute, sourceRegistry);
      const { since, until } = zeitraum(eingabe, heute);
      if (Date.parse(since) < Date.parse(heute) - MAX_TAGE * 86_400_000) {
        return {
          resultCount: 0,
          sources: '',
          ...werkzeugFehler({
            art: 'ungueltige_eingabe',
            ursache: `Der Bestand reicht höchstens ${MAX_TAGE} Tage zurück`,
            befund: `Angefragt ab ${since}`,
            naechsterSchritt: 'Frag einen kürzeren Zeitraum ab',
          }),
        };
      }
      const land = eingabe.land ?? (eingabe.landesverband ? null : isAT ? 'AT' : 'DE');
      const filter = [
        eingabe.vor_einem_jahr ? 'heute vor einem Jahr' : `${since} bis ${until ?? 'heute'}`,
        eingabe.plattform,
        eingabe.konto ? `@${eingabe.konto}` : null,
        eingabe.landesverband,
        land,
      ]
        .filter(Boolean)
        .join(', ');

      let posts: SocialPost[];
      try {
        posts = await readSocialPosts({
          since,
          until,
          platform: eingabe.plattform ?? null,
          account: eingabe.konto?.replace(/^@/, '') ?? null,
          landesverband: eingabe.landesverband?.toUpperCase() ?? null,
          country: land,
          limit: eingabe.anzahl ?? STANDARD_ANZAHL,
        });
      } catch (error) {
        log.warn(`[social_posts_lesen] nicht lesbar (${filter}): ${(error as Error).message}`);
        return {
          resultCount: 0,
          sources: '',
          ...werkzeugFehler({
            art: 'nicht_verfuegbar',
            ursache: 'Die Post-Sammlung ist gerade nicht lesbar',
            befund: `Angefragt: ${filter}`,
            naechsterSchritt:
              'Das heißt nicht, dass nichts gepostet wurde; sag offen, dass der Abruf nicht lief',
          }),
        };
      }

      if (posts.length === 0) {
        return {
          ...leeresErgebnis({
            filter,
            hinweis:
              'Der Bestand enthält nur Posts mit Datum (gesammelt seit Einführung der Friends) und keine Posts unter 20 Zeichen. Versuche einen längeren Zeitraum oder lass Konto/Plattform weg.',
          }),
          sources: '',
        };
      }

      const quellen: SearchResult[] = posts.map((p) => ({
        source: 'social',
        title: `${p.account ? `@${p.account}` : p.platform} · ${p.platform} · ${p.publishedAt.slice(0, 10)}`,
        content: p.text,
        url: p.url,
      }));
      const sources = sourceRegistry.register(quellen, { snippetChars: TEXT_ZEICHEN });
      return { resultCount: posts.length, filter, results: posts.map(zeile), sources };
    },
  });
}
