/**
 * `briefing_lesen`: die Daten der Seite /briefing im Chat. Dieselben Lesefunktionen
 * wie die Seite, kein zweiter Weg zur Lage:
 *
 * - Lage (weder `thema` noch `suche`): Themen, Schlagwörter und X-Trends aus dem
 *   Monitor-Snapshot, „Heute wichtig", „Über die Grünen" und die Landesverbände —
 *   mit `land` die Landesansicht (`getLandBriefing`) samt Landtag, ohne Umfrage
 *   (die liefert `umfragen`, eine Tür je Frage).
 * - Suche (`thema` und/oder `suche`): Meldungen über `findArticles`, kombinierbar
 *   mit Region bzw. Land und einem Zeitraum bis zur Aufbewahrung (7 Tage).
 *
 * Was ein Bereich nicht hergibt (X-Trends je Land, Landesverbände in Österreich,
 * Landtag ohne Landtags-Notebook), steht als `hinweis` im Ergebnis, nie still.
 *
 * Jede Meldung geht mit URL ins Quellenregister, die Wortlisten als Notiz: im
 * Split-Modus liest das Antwortmodell nur das Register.
 */
import {
  monitorLandSchema,
  topicCategorySchema,
  type LandtagDocument,
  type MonitorArticle,
  type MonitorKeywordEntry,
  type MonitorLand,
  type MonitorLocale,
  type SocialTrend,
  type TopicCategory,
  type TopicScore,
  type WhatHappenedArticle,
} from '@gruenerator/contracts';
import { LANDESVERBAENDE, type LandesverbandId } from '@gruenerator/shared/agents';
import { tool, type Tool } from 'ai';
import { z } from 'zod';

import {
  getRecentLvArticlesFor,
  getWhatHappened,
} from '../../../services/monitor/ContentSyncEventsService.js';
import { landLocale, landtagCollectionOf } from '../../../services/monitor/laender.js';
import { getLandBriefing } from '../../../services/monitor/landBriefing.js';
import {
  findArticles,
  getKeywordArticles,
  getLatestSnapshot,
  searchArticlesByKeywords,
} from '../../../services/monitor/MonitorService.js';
import { TOPIC_NAMES } from '../../../services/monitor/types.js';
import { getEntityForLocale } from '../../../services/monitor/watcherEntities.js';
import { createLogger } from '../../../utils/logger.js';
import { type SourceRegistry } from '../services/agenticLoop/sourceRegistry.js';

import { leeresErgebnis, werkzeugFehler } from './toolFailure.js';

import type { ChatGraphState, SearchResult } from '../../../agents/langgraph/ChatGraph/types.js';

const log = createLogger('BriefingLesen');

export const BRIEFING_BEREICHE = [
  'themen',
  'schlagwoerter',
  'x_trends',
  'wichtig',
  'gruene',
  'landesverbaende',
  'landtag',
] as const;
type Bereich = (typeof BRIEFING_BEREICHE)[number];

const BEREICH_LABEL: Record<Bereich, string> = {
  themen: 'Themen',
  schlagwoerter: 'Schlagwörter',
  x_trends: 'X-Trends',
  wichtig: 'Heute wichtig',
  gruene: 'Über die Grünen',
  landesverbaende: 'Landesverbände',
  landtag: 'Landtag',
};

/** Landesverbände mit eigenem Feed: nur Deutschland, der Feed kennt kein Österreich. */
const DE_LANDESVERBAENDE = LANDESVERBAENDE.filter((lv) => lv.audience === 'de-DE');
// z.enum braucht ein nicht-leeres Tupel; die Registry ist `as const`, der Filter weitet nur den Typ.
const LV_IDS = DE_LANDESVERBAENDE.map((lv) => lv.id) as [LandesverbandId, ...LandesverbandId[]];

const STANDARD_ANZAHL = 4;
const MAX_ANZAHL = 8;
const WORTLISTE = 10;
const MAX_THEMEN = 8;
/** Der Anriss im Register; die Zeilen fürs UI tragen keinen, das Modell liest ihn dort. */
const ANRISS_ZEICHEN = 200;
const STANDARD_LV_TAGE = 7;
/** Landesansichten mit Landtag — aus der Länder-Konfiguration, damit ein neues Land mitkommt. */
const LANDTAG_LAENDER = monitorLandSchema.options
  .filter((land) => landtagCollectionOf(land) !== null)
  .join(', ');

export const briefingLesenInputSchema = z.object({
  bereiche: z
    .array(z.enum(BRIEFING_BEREICHE))
    .optional()
    .describe('Ohne thema/suche; weglassen = alle'),
  region: z.enum(['de', 'at']).optional().describe('Weglassen = Region der Person'),
  land: monitorLandSchema.optional(),
  thema: topicCategorySchema.optional().describe('Meldungen zu diesem Politikfeld'),
  suche: z
    .string()
    .trim()
    .min(2)
    .max(100)
    .optional()
    .describe('Meldungen mit diesem Text, z.B. "Klimageld"'),
  zeitraum_tage: z.number().int().min(1).max(7).optional().describe('Standard 1, Landesverbände 7'),
  landesverband: z.enum(LV_IDS).optional().describe('Nur wenn erfragt'),
  anzahl: z
    .number()
    .int()
    .min(1)
    .max(MAX_ANZAHL)
    .optional()
    .describe(`Je Bereich, Standard ${STANDARD_ANZAHL}`),
});
type Eingabe = z.infer<typeof briefingLesenInputSchema>;

interface Zeile {
  title: string;
  url: string;
  quelle: string;
  datum: string | null;
  bereich: Bereich | 'meldungen';
  /** Nur fürs Register: dort liest das Modell den Anriss. */
  anriss: string;
}

interface Sammlung {
  stand: string | null;
  themen: string[];
  schlagwoerter: string[];
  x_trends: string[];
  zeilen: Zeile[];
  hinweise: string[];
}

const tag = (iso: string | null | undefined): string | null => (iso ? iso.slice(0, 10) : null);
const kurz = (text: string): string =>
  text.length > ANRISS_ZEICHEN ? `${text.slice(0, ANRISS_ZEICHEN - 1).trimEnd()}…` : text;
const themaName = (topic: string): string => TOPIC_NAMES[topic] ?? topic;

type Meldung = Pick<MonitorArticle, 'title' | 'url' | 'source' | 'publishedAt' | 'excerpt'>;

function ausMeldung(a: Meldung, bereich: Zeile['bereich']): Zeile {
  return {
    title: a.title,
    url: a.url,
    quelle: a.source,
    datum: tag(a.publishedAt),
    bereich,
    anriss: kurz(a.excerpt),
  };
}

function ausLvBeitrag(a: WhatHappenedArticle): Zeile {
  return {
    title: a.title,
    url: a.sourceUrl,
    quelle: a.sourceName,
    datum: tag(a.publishedAt ?? a.indexedAt),
    bereich: 'landesverbaende',
    anriss: kurz(a.excerpt ?? ''),
  };
}

function ausLandtag(d: LandtagDocument): Zeile {
  const art = [d.docType, d.documentNumber].filter(Boolean).join(' ');
  return {
    title: d.title,
    url: d.url,
    quelle: 'Landtag',
    datum: tag(d.publishedAt),
    bereich: 'landtag',
    anriss: [art, d.parties.join(', ')].filter(Boolean).join(' · '),
  };
}

type ThemenStand = {
  createdAt: string;
  topics: readonly Pick<TopicScore, 'topic' | 'articleCount'>[];
  keywords: readonly Pick<MonitorKeywordEntry, 'keyword' | 'topic'>[];
};

function themenListe(topics: ThemenStand['topics'], nur: TopicCategory | null): string[] {
  const sortiert = [...topics]
    .filter((t) => t.articleCount > 0)
    .sort((a, b) => b.articleCount - a.articleCount);
  return sortiert
    .map((t, i) => ({ t, rang: i + 1 }))
    .filter(({ t }) => !nur || t.topic === nur)
    .slice(0, MAX_THEMEN)
    .map(({ t, rang }) => `${rang}. ${themaName(t.topic)} (${t.articleCount} Meldungen)`);
}

function schlagwortListe(keywords: ThemenStand['keywords'], nur: TopicCategory | null): string[] {
  return keywords
    .filter((k) => !nur || k.topic === nur)
    .slice(0, WORTLISTE)
    .map((k) => k.keyword);
}

const trendListe = (trends: readonly SocialTrend[]): string[] =>
  [...trends]
    .sort((a, b) => a.rank - b.rank)
    .slice(0, WORTLISTE)
    .map((t) => t.name);

/** Die Bereiche, die ein Aufruf liest: gewählt, sonst alles, was der Kontext hat. */
function gewaehlteBereiche(eingabe: Eingabe, region: MonitorLocale, land: MonitorLand | null) {
  if (eingabe.bereiche?.length) return new Set<Bereich>(eingabe.bereiche);
  if (eingabe.landesverband) return new Set<Bereich>(['landesverbaende']);
  const alle = new Set<Bereich>(BRIEFING_BEREICHE);
  if (land) alle.delete('x_trends');
  if (!land || landtagCollectionOf(land) === null) alle.delete('landtag');
  if (region === 'at') alle.delete('landesverbaende');
  return alle;
}

interface Kontext {
  eingabe: Eingabe;
  region: MonitorLocale;
  land: MonitorLand | null;
  anzahl: number;
  sammlung: Sammlung;
}

type Aufgabe = { bereich: string; lauf: () => Promise<void> };

function lageNational(k: Kontext, bereiche: Set<Bereich>): Aufgabe[] {
  const { eingabe, region, anzahl, sammlung } = k;
  const aufgaben: Aufgabe[] = [];
  if (bereiche.has('themen') || bereiche.has('schlagwoerter') || bereiche.has('x_trends')) {
    aufgaben.push({
      bereich: 'Themen',
      lauf: async () => {
        const snap = await getLatestSnapshot(region);
        if (!snap) throw new Error('kein Monitor-Snapshot');
        sammlung.stand = snap.createdAt;
        if (bereiche.has('themen')) sammlung.themen = themenListe(snap.topics, null);
        if (bereiche.has('schlagwoerter'))
          sammlung.schlagwoerter = schlagwortListe(snap.keywords, null);
        if (bereiche.has('x_trends')) sammlung.x_trends = trendListe(snap.socialTrends);
      },
    });
  }
  if (bereiche.has('wichtig')) {
    aufgaben.push({
      bereich: BEREICH_LABEL.wichtig,
      lauf: async () => {
        const { articles } = await getKeywordArticles(region, anzahl);
        sammlung.zeilen.push(...articles.map((a) => ausMeldung(a, 'wichtig')));
      },
    });
  }
  if (bereiche.has('gruene')) {
    aufgaben.push({
      bereich: BEREICH_LABEL.gruene,
      lauf: async () => {
        const entity = getEntityForLocale(region);
        const articles = await searchArticlesByKeywords(
          entity.keywords,
          region,
          anzahl,
          entity.excludePatterns,
          (eingabe.zeitraum_tage ?? 1) * 24 + 1
        );
        sammlung.zeilen.push(...articles.map((a) => ausMeldung(a, 'gruene')));
      },
    });
  }
  if (bereiche.has('landesverbaende')) {
    if (region === 'at') {
      sammlung.hinweise.push('Beiträge der Landesverbände gibt es nur für Deutschland.');
    } else {
      aufgaben.push({
        bereich: BEREICH_LABEL.landesverbaende,
        lauf: async () => {
          const tage = eingabe.zeitraum_tage ?? STANDARD_LV_TAGE;
          const lv = eingabe.landesverband
            ? DE_LANDESVERBAENDE.find((e) => e.id === eingabe.landesverband)
            : null;
          const beitraege = lv
            ? await getRecentLvArticlesFor(
                typeof lv.codes === 'string' ? [lv.codes] : lv.codes,
                tage,
                anzahl
              )
            : (await getWhatHappened({ days: tage })).days
                .flatMap((d) => d.articles)
                .slice(0, anzahl);
          sammlung.zeilen.push(...beitraege.map(ausLvBeitrag));
        },
      });
    }
  }
  if (bereiche.has('landtag')) {
    sammlung.hinweise.push(
      `Landtags-Dokumente gibt es nur in der Landesansicht (land), heute für ${LANDTAG_LAENDER}.`
    );
  }
  return aufgaben;
}

function lageLand(k: Kontext, bereiche: Set<Bereich>, land: MonitorLand): Aufgabe[] {
  const { eingabe, anzahl, sammlung } = k;
  if (bereiche.has('x_trends')) {
    sammlung.hinweise.push('X-Trends gibt es nur bundesweit, nicht je Bundesland.');
  }
  return [
    {
      bereich: 'Landesansicht',
      lauf: async () => {
        const b = await getLandBriefing(land);
        sammlung.stand = b.createdAt;
        if (bereiche.has('themen')) sammlung.themen = themenListe(b.topics, null);
        if (bereiche.has('schlagwoerter'))
          sammlung.schlagwoerter = schlagwortListe(b.keywords, null);
        if (bereiche.has('wichtig'))
          sammlung.zeilen.push(
            ...b.important.slice(0, anzahl).map((a) => ausMeldung(a, 'wichtig'))
          );
        if (bereiche.has('gruene'))
          sammlung.zeilen.push(...b.greens.slice(0, anzahl).map((a) => ausMeldung(a, 'gruene')));
        if (bereiche.has('landesverbaende')) {
          if (b.landesverband === null) {
            sammlung.hinweise.push('Für dieses Land gibt es keinen Landesverbands-Feed.');
          } else {
            const ab = eingabe.zeitraum_tage ? tagVor(eingabe.zeitraum_tage) : null;
            const beitraege = b.landesverband.filter(
              (a) => !ab || (tag(a.publishedAt ?? a.indexedAt) ?? '') >= ab
            );
            sammlung.zeilen.push(...beitraege.slice(0, anzahl).map(ausLvBeitrag));
          }
        }
        if (bereiche.has('landtag')) {
          if (b.landtag === null) {
            sammlung.hinweise.push(
              landtagCollectionOf(land)
                ? 'Die Landtags-Dokumente sind gerade nicht verfügbar.'
                : `Landtags-Dokumente gibt es in der Landesansicht heute nur für ${LANDTAG_LAENDER}.`
            );
          } else {
            sammlung.zeilen.push(...b.landtag.slice(0, anzahl).map(ausLandtag));
          }
        }
      },
    },
  ];
}

function tagVor(tage: number): string {
  return new Date(Date.now() - (tage - 1) * 86_400_000).toISOString().slice(0, 10);
}

function suche(k: Kontext): Aufgabe[] {
  const { eingabe, region, land, anzahl, sammlung } = k;
  const thema = eingabe.thema ?? null;
  const aufgaben: Aufgabe[] = [
    {
      bereich: 'Meldungen',
      lauf: async () => {
        const articles = await findArticles({
          locale: region,
          ...(thema && { topic: thema }),
          ...(eingabe.suche && { query: eingabe.suche }),
          ...(land && { land }),
          sinceHours: (eingabe.zeitraum_tage ?? 1) * 24 + 1,
          limit: anzahl,
        });
        sammlung.zeilen.push(...articles.map((a) => ausMeldung(a, 'meldungen')));
      },
    },
  ];
  if (thema) {
    aufgaben.push({
      bereich: 'Themen',
      lauf: async () => {
        const quelle: ThemenStand | null = land
          ? await getLandBriefing(land)
          : await getLatestSnapshot(region);
        if (!quelle) throw new Error('kein Monitor-Snapshot');
        sammlung.stand = quelle.createdAt;
        sammlung.themen = themenListe(quelle.topics, thema);
        sammlung.schlagwoerter = schlagwortListe(quelle.keywords, thema);
      },
    });
  }
  return aufgaben;
}

function filterText(eingabe: Eingabe, region: MonitorLocale, land: MonitorLand | null): string {
  return [
    land ?? (region === 'at' ? 'Österreich' : 'Deutschland'),
    eingabe.thema ? `Thema ${themaName(eingabe.thema)}` : '',
    eingabe.suche ? `Suche „${eingabe.suche}“` : '',
    eingabe.zeitraum_tage ? `${eingabe.zeitraum_tage} Tage` : '',
    eingabe.landesverband
      ? `Landesverband ${DE_LANDESVERBAENDE.find((e) => e.id === eingabe.landesverband)?.title}`
      : '',
    eingabe.bereiche?.length
      ? `Bereiche ${eingabe.bereiche.map((b) => BEREICH_LABEL[b]).join(', ')}`
      : '',
  ]
    .filter(Boolean)
    .join(', ');
}

/** Ohne Doppel: dieselbe Meldung kann „wichtig" und „über die Grünen" sein. */
function ohneDoppel(zeilen: readonly Zeile[]): Zeile[] {
  const gesehen = new Set<string>();
  return zeilen.filter((z) => (gesehen.has(z.url) ? false : (gesehen.add(z.url), true)));
}

export function makeBriefingLesenTool(ctx: {
  sourceRegistry: SourceRegistry;
  state: Pick<ChatGraphState, 'userLocale'>;
}): Tool {
  const { sourceRegistry, state } = ctx;
  const isAT = state.userLocale === 'de-AT';
  const laender = monitorLandSchema.options.join(', ');
  return tool({
    description: `Lage des Tages (Nachrichten-Monitor, stündlich): Themen, Schlagwörter, X-Trends, „Heute wichtig“, Presse über die Grünen${isAT ? '' : ', Landesverbände'}. Ohne land bundesweit, land = Landesansicht (${laender}); thema/suche = Meldungen der letzten Tage.
NUTZE WENN nach der aktuellen Lage${isAT ? '' : ' oder Neuem aus einem Landesverband'} gefragt wird ("Was ist heute los?", "Was trendet auf X?") oder ein Text an Aktuelles anknüpfen soll.
NICHT für Umfragewerte (umfragen), Recherche darüber hinaus (web_search) oder bloß, weil ein Briefing als Text bestellt wird.`,
    inputSchema: briefingLesenInputSchema,
    execute: async (eingabe) => {
      const land = eingabe.land ?? null;
      const region: MonitorLocale = land
        ? landLocale(land)
        : (eingabe.region ?? (isAT ? 'at' : 'de'));
      const anzahl = eingabe.anzahl ?? STANDARD_ANZAHL;
      const sammlung: Sammlung = {
        stand: null,
        themen: [],
        schlagwoerter: [],
        x_trends: [],
        zeilen: [],
        hinweise: [],
      };
      const k: Kontext = { eingabe, region, land, anzahl, sammlung };
      const filter = filterText(eingabe, region, land);

      const aufgaben =
        eingabe.thema || eingabe.suche
          ? suche(k)
          : land
            ? lageLand(k, gewaehlteBereiche(eingabe, region, land), land)
            : lageNational(k, gewaehlteBereiche(eingabe, region, land));

      const laeufe = await Promise.allSettled(aufgaben.map((a) => a.lauf()));
      const fehlgeschlagen = aufgaben.filter((a, i) => {
        const lauf = laeufe[i];
        if (lauf?.status !== 'rejected') return false;
        log.warn(`[briefing_lesen] ${a.bereich} nicht lesbar (${filter}): ${lauf.reason}`);
        return true;
      });

      const zeilen = ohneDoppel(sammlung.zeilen);
      const leer =
        zeilen.length === 0 &&
        sammlung.themen.length === 0 &&
        sammlung.schlagwoerter.length === 0 &&
        sammlung.x_trends.length === 0;

      if (leer && aufgaben.length > 0 && fehlgeschlagen.length === aufgaben.length) {
        return {
          resultCount: 0,
          sources: '',
          ...werkzeugFehler({
            art: 'nicht_verfuegbar',
            ursache: 'Das Briefing ist gerade nicht lesbar',
            befund: `Angefragt: ${filter}`,
            naechsterSchritt:
              'Das heißt nicht, dass nichts passiert ist; nenne keine Nachrichten aus dem Gedächtnis und sag offen, dass der Abruf nicht lief',
          }),
        };
      }
      if (leer) {
        return {
          ...leeresErgebnis({
            filter,
            hinweis: [
              ...sammlung.hinweise,
              eingabe.thema || eingabe.suche
                ? 'Versuche einen längeren Zeitraum (zeitraum_tage) oder ein allgemeineres Stichwort'
                : '',
            ]
              .filter(Boolean)
              .join(' '),
          }),
          sources: '',
        };
      }

      if (sammlung.themen.length)
        sourceRegistry.note('Briefing: Themen', sammlung.themen.join('; '));
      if (sammlung.schlagwoerter.length)
        sourceRegistry.note('Briefing: Schlagwörter', sammlung.schlagwoerter.join(', '));
      if (sammlung.x_trends.length)
        sourceRegistry.note('Briefing: X-Trends', sammlung.x_trends.join(', '));
      const quellen: SearchResult[] = zeilen.map((z) => ({
        source: 'briefing',
        title: `${z.title} (${z.quelle}${z.datum ? `, ${z.datum}` : ''})`,
        // RSS-Meldungen kommen ohne Anriss; ohne Inhalt verwirft das Register die Quelle.
        content: z.anriss || z.title,
        url: z.url,
      }));
      const sources = sourceRegistry.register(quellen, {
        snippetChars: ANRISS_ZEICHEN,
        inventory: true,
      });

      const teilweise = fehlgeschlagen.length > 0;
      const hinweise = [
        ...sammlung.hinweise,
        teilweise ? `Nicht lesbar war: ${fehlgeschlagen.map((a) => a.bereich).join(', ')}.` : '',
      ].filter(Boolean);
      return {
        resultCount: zeilen.length,
        stand: sammlung.stand,
        filter,
        ...(sammlung.themen.length && { themen: sammlung.themen }),
        ...(sammlung.schlagwoerter.length && { schlagwoerter: sammlung.schlagwoerter }),
        ...(sammlung.x_trends.length && { x_trends: sammlung.x_trends }),
        results: zeilen.map(({ anriss: _anriss, ...zeile }) => zeile),
        sources,
        ...(hinweise.length && { hinweis: hinweise.join(' ') }),
        ...(teilweise && {
          fehlerArt: 'teilweise' as const,
          naechsterSchritt: 'Antworte aus dem, was vorliegt, und sag, welcher Bereich fehlt',
        }),
      };
    },
  });
}
