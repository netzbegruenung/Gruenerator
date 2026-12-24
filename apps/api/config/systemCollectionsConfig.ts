/**
 * System Collections Configuration
 *
 * Single source of truth for all system-level notebook collections.
 * These are pre-configured collections containing official party documents
 * that are available to all users without requiring ownership.
 */

import { type ProductDefinition } from '@gruenerator/shared/products';
import {
  LV_CONTENT_TYPE_LABELS,
  LV_SOURCE_TYPE_LABELS,
  type CuratedListId,
  type FilterableFieldName,
  type LandesverbandSourceId,
  type LandesverbandSourceType,
  type ValueLabelsFor,
} from '@gruenerator/shared/search';

import { TOPIC_NAMES } from '../services/monitor/types.js';
import { type RemoteSourceId } from '../services/notebook/remoteSources/ids.js';

import { ANTRAGSGRUEN_SOURCE_IDS } from './antragsgruenInstances.js';
import { CURRENT_PRODUCT } from './product.js';

import type { QdrantFilter } from '../database/services/QdrantService/types.js';

// =============================================================================
// Type Definitions
// =============================================================================

/**
 * Filterable field declaration for a system collection.
 *
 * Field name is constrained to the `FilterableFieldName` registry (typos at
 * declaration sites fail compile). `valueLabels` keys are narrowed per-field
 * via `ValueLabelsFor<F>` — `source_id` only accepts `LandesverbandSourceId`,
 * `curated_lists` only accepts `CuratedListId`, etc. Default `F = FilterableFieldName`
 * keeps consumer iteration (`for (const field of filterableFields)`) simple:
 * the union of all branches has `valueLabels?: Record<string, string> | undefined`,
 * which property-access sites can use without manual narrowing.
 */
export interface FilterableField<F extends FilterableFieldName = FilterableFieldName> {
  field: F;
  label: string;
  type: 'keyword' | 'date_range';
  valueLabels?: ValueLabelsFor<F>;
  // Backend-only facet (themes/persons): in the notebook UI, out of the MCP catalog.
  mcpHidden?: boolean;
  /**
   * Manual research only — `notebookContractRouter.getFilters`, which feeds the
   * notebook CHAT surface, skips it. Set on facets whose values are only usable
   * when you can see and pick them from a list, not when a chat turn silently
   * carries them along.
   */
  researchOnly?: boolean;
  /**
   * Behind „Weitere Filter“ instead of offered directly. Each notebook shows at
   * most four keyword facets directly; the rest stay one click away.
   */
  collapsed?: boolean;
}

export interface DefaultFilter {
  field: string;
  value: string | string[];
}

interface SystemCollectionBase {
  id: string;
  // Chat-facing key (e.g. `bayern`) COLLECTION_MAP derives from; distinct from
  // the `-system` id, which is the wire contract for notebook filters + embed.
  key: string;
  name: string;
  description: string;
  minQuality: number;
  recallLimit: number;
  filterableFields: FilterableField[];
  defaultFilter?: DefaultFilter; // Auto-applied filter for this collection view
  country?: 'DE' | 'AT';
  includeInDefaultSearch?: boolean;
  mcpExposed: boolean;
  // Agent-only: never in galleries, the MCP catalog, or "search all" sweeps.
  agentOnly?: boolean;
  // One point per document, without `chunk_index` — facet counts take every point.
  unchunked?: boolean;
  // `doc_type`s, die ihrem Ursprung in die Trefferliste folgen (Payload `vorgang_id`
  // = Verfahren des Ursprungs). Siehe `dependentExpansion.ts`.
  dependentDocTypes?: readonly string[];
  // `content_type`s, die bei `sourceTier: 'documents-first'` einen kleinen
  // Abschlag bekommen (#4307). Siehe `services/search/sourceTier.ts`.
  demotedContentTypes?: readonly string[];
}

export interface QdrantSystemCollectionConfig extends SystemCollectionBase {
  qdrantCollection: string;
}

/**
 * Served by another service's HTTP API instead of our Qdrant
 * (`services/notebook/remoteSources/`). Deliberately WITHOUT `qdrantCollection`:
 * every reader of that field fails to compile on the union and has to decide
 * what a remote collection means for it. An optional field would let
 * `searchCollection: config.qdrantCollection` compile as `undefined` and
 * silently search the `documents` collection.
 */
export interface RemoteSystemCollectionConfig extends SystemCollectionBase {
  remote: RemoteSourceId;
}

export type SystemCollectionConfig = QdrantSystemCollectionConfig | RemoteSystemCollectionConfig;

export function isRemoteCollection(
  config: SystemCollectionConfig
): config is RemoteSystemCollectionConfig {
  return 'remote' in config;
}

/** Wohin eine Suche über diese Sammlung geht — in die Such-Options gespreizt. */
export function systemSearchTarget(
  config: SystemCollectionConfig
): { searchCollection: string } | { remoteSource: RemoteSourceId } {
  return isRemoteCollection(config)
    ? { remoteSource: config.remote }
    : { searchCollection: config.qdrantCollection };
}

export interface SearchParams {
  limit: number;
  threshold: number;
  recallLimit: number;
  vectorWeight: number;
  textWeight: number;
  mode: 'hybrid';
  qualityMin?: number;
}

export interface SubcategoryFilters {
  primary_category?: string | string[];
  content_type?: string | string[];
  subcategories?: string | string[];
  country?: string | string[];
  region?: string | string[];
  landesverband?: string | string[];
  gremium?: string | string[];
  source_id?: LandesverbandSourceId | LandesverbandSourceId[];
  source_type?: LandesverbandSourceType | LandesverbandSourceType[];
  curated_lists?: CuratedListId | CuratedListId[];
  themes?: string | string[];
  persons?: string | string[];
  // Abgeordnetenwatch notebook facets — must be applied by buildSubcategoryFilter,
  // otherwise selecting them in the notebook UI silently returns unfiltered results.
  parliament?: string | string[];
  party?: string | string[];
  income_level?: string | string[];
  gruene_vote?: string | string[];
  // Bundestag-DIP notebook facets (`party` above is shared with it).
  wahlperiode?: string | string[];
  speaker?: string | string[];
  drucksachetyp?: string | string[];
  urheber?: string | string[];
  section_type?: string | string[];
  // Landtage: Dokumenttyp (Antrag, Antwort, Beratung (öffentlich), …),
  // Redner*innen und Fragesteller*innen, deren Fraktion, Ergebnis der Beratung.
  doc_type?: string | string[];
  speakers?: string | string[];
  speaker_party?: string | string[];
  ergebnis?: string | string[];
  // Bayerischer Landtag: Schlagworte der Landtagsdokumentation.
  schlagworte?: string | string[];
  // Wahlprüfsteine (Bund/Europa)
  wahl?: string | string[];
  ebene?: string | string[];
  date_from?: string;
  date_to?: string;
}

/**
 * Keys of `SubcategoryFilters` that hold multi-value (string | string[]) match filters.
 * Excludes the date range keys. Used by `buildSubcategoryFilter` for typed iteration.
 */
const MULTI_VALUE_FILTER_KEYS = [
  'primary_category',
  'content_type',
  'subcategories',
  'country',
  'region',
  'landesverband',
  'gremium',
  'source_id',
  'source_type',
  'curated_lists',
  'themes',
  'persons',
  'parliament',
  'party',
  'income_level',
  'gruene_vote',
  'wahlperiode',
  'speaker',
  'drucksachetyp',
  'urheber',
  'section_type',
  'doc_type',
  'speakers',
  'speaker_party',
  'ergebnis',
  'schlagworte',
  'wahl',
  'ebene',
] as const satisfies ReadonlyArray<keyof SubcategoryFilters>;

export interface SystemCollectionObject {
  id: string;
  user_id: 'SYSTEM';
  name: string;
  description: string;
  settings: {
    system_collection: true;
    min_quality: number;
  };
  [key: string]: unknown;
}

// =============================================================================
// Default Search Parameters
// =============================================================================

export const DEFAULT_SEARCH_PARAMS: SearchParams = {
  limit: 30,
  threshold: 0.35,
  recallLimit: 50,
  vectorWeight: 0.7,
  textWeight: 0.3,
  mode: 'hybrid',
};

// =============================================================================
// System Collections
// =============================================================================

/** Wahlen im Wahlprüfstein-Korpus (Payload-Feld `wahl`). */
export const WAHLPRUEFSTEIN_WAHL_LABELS: Record<string, string> = {
  btw21: 'Bundestagswahl 2021',
  btw25: 'Bundestagswahl 2025',
  ew24: 'Europawahl 2024',
};

/** Shared "Typ" filter declaration reused across every Landesverband system collection. */
const LV_CONTENT_TYPE_FIELD: FilterableField<'content_type'> = {
  field: 'content_type',
  label: 'Typ',
  type: 'keyword',
  valueLabels: LV_CONTENT_TYPE_LABELS,
};

/**
 * Filter für Parteitagsdokumente aus Antragsgrün (`ParteitageScraper`). Im
 * LV-Notebook belegen nur diese Dokumente die Felder; wer danach filtert, sieht
 * also nur Parteitagsmaterial — gewollt. Der Verfahrensvorschlag heißt auch
 * hier so: er ist eine Empfehlung der Antragskommission, kein Abstimmungsergebnis.
 */
const PARTEITAG_FIELDS: FilterableField[] = [
  { field: 'parteitag', label: 'Parteitag', type: 'keyword' },
  { field: 'tagesordnungspunkt', label: 'Tagesordnungspunkt', type: 'keyword', collapsed: true },
  { field: 'antragsteller', label: 'Antragsteller*in', type: 'keyword', collapsed: true },
  {
    field: 'votum',
    label: 'Verfahrensvorschlag der Antragskommission',
    type: 'keyword',
    collapsed: true,
  },
];

/** Shared "Organ" filter declaration — only used by LVs that have both Landesverband and Fraktion. */
const LV_SOURCE_TYPE_FIELD: FilterableField<'source_type'> = {
  field: 'source_type',
  label: 'Organ',
  type: 'keyword',
  valueLabels: LV_SOURCE_TYPE_LABELS,
};

/**
 * NLP-enriched per-document facets, appended to every in-scope collection below.
 * `themes` maps the topic categories (`topicCategorySchema`) to German labels; `persons` are raw
 * spaCy NER names (no label vocabulary). Populated by the nightly enrichment job.
 */
const THEMES_FIELD: FilterableField<'themes'> = {
  field: 'themes',
  label: 'Thema',
  type: 'keyword',
  valueLabels: TOPIC_NAMES,
  mcpHidden: true,
};

/**
 * Research-only: the value vocabulary is raw NER output, so it needs the manual
 * search's visible chip list to be usable at all. In the chat filter menu it
 * offered names that mostly say "this document mentions someone", and a chosen
 * one then narrowed every following answer invisibly.
 */
const PERSONS_FIELD: FilterableField<'persons'> = {
  field: 'persons',
  label: 'Person',
  type: 'keyword',
  mcpHidden: true,
  researchOnly: true,
  collapsed: true,
};

// Werte von `section_type` im Bundestag-DIP-Notebook: Redeform (Reden) bzw.
// Abschnittsart (Drucksachen). Unbekannte Werte erscheinen roh.
const BUNDESTAG_SECTION_TYPE_LABELS: Record<string, string> = {
  rede: 'Rede',
  befragung: 'Regierungsbefragung',
  fragestunde: 'Fragestunde',
  fragestunde_antwort: 'Fragestunde (Antwort)',
  zwischenfrage: 'Zwischenfrage',
  kurzintervention: 'Kurzintervention',
  kurzbeitrag: 'Kurzbeitrag',
  sonstiges: 'Sonstiger Beitrag',
  overview: 'Vorblatt',
  problem: 'A. Problem',
  loesung: 'B. Lösung',
  alternativen: 'C. Alternativen',
  haushalt: 'D. Haushaltsausgaben',
  erfuellung: 'E. Erfüllungsaufwand',
  kosten: 'F. Weitere Kosten',
  artikel: 'Gesetzesartikel',
  begruendung: 'Begründung',
  begruendung_header: 'Begründung',
  begruendung_allgemein: 'Begründung (allgemein)',
  begruendung_besonders: 'Begründung (besonderer Teil)',
  begruendung_artikel: 'Begründung zu Artikel',
  vorbemerkung: 'Vorbemerkung',
  question: 'Einzelfrage',
  introduction: 'Einleitung',
  resolution: 'Beschlussantrag',
  resolution_point: 'Beschlusspunkt',
  section: 'Abschnitt',
  paragraph: 'Abschnitt',
};

// Ausschuss-Kürzel des Landtags NRW (18. WP) in der Großschreibung, die
// `ausschussOf` speichert. Namen laut landtag.nrw.de › Fachausschüsse, Stand
// 08.10.2026. Gemeinsame Sitzungen trägt ein Protokoll als ein Kürzel je Ausschuss.
const NRW_AUSSCHUSS_LABELS: Record<string, string> = {
  ABWD: 'Ausschuss für Bauen, Wohnen und Digitalisierung',
  AEI: 'Ausschuss für Europa und Internationales',
  AFKJ: 'Ausschuss für Familie, Kinder und Jugend',
  AGF: 'Ausschuss für Gleichstellung und Frauen',
  AGS: 'Ausschuss für Arbeit, Gesundheit und Soziales',
  AHEIKO: 'Ausschuss für Heimat und Kommunales',
  AHK: 'Ausschuss für Haushaltskontrolle',
  AKM: 'Ausschuss für Kultur und Medien',
  ASB: 'Ausschuss für Schule und Bildung',
  AULNV:
    'Ausschuss für Umwelt, Natur- und Verbraucherschutz, Landwirtschaft, Forsten und ländliche Räume',
  AWIKE: 'Ausschuss für Wirtschaft, Industrie, Klimaschutz und Energie',
  'AWIKE/UAB': 'Unterausschuss Bergbausicherheit',
  HFA: 'Haushalts- und Finanzausschuss',
  'HFA/UALS': 'Unterausschuss Landesbetriebe und Sondervermögen',
  'HFA/UAP': 'Unterausschuss Personal',
  HPA: 'Hauptausschuss',
  IA: 'Innenausschuss',
  INTA: 'Integrationsausschuss',
  KISCHKO: 'Kinderschutzkommission',
  PETA: 'Petitionsausschuss',
  RA: 'Rechtsausschuss',
  SPA: 'Sportausschuss',
  VA: 'Verkehrsausschuss',
  WISSA: 'Wissenschaftsausschuss',
  WPA: 'Wahlprüfungsausschuss',
};

// Einkommensstufen des Bundestags (alle Nebentätigkeiten mit Stufe sind
// Bundestag). Grenzen nachgeprüft an den Beträgen der abgeordnetenwatch-API,
// 08.10.2026: jede Stufe liegt in ihrem Band. Eine Stufe 0 kommt im Bestand
// nicht vor (Facette 1–10, 8.297 Punkte).
const AW_INCOME_LABELS: Record<string, string> = {
  '1': '1.000–3.500 €',
  '2': '3.500–7.000 €',
  '3': '7.000–15.000 €',
  '4': '15.000–30.000 €',
  '5': '30.000–50.000 €',
  '6': '50.000–75.000 €',
  '7': '75.000–100.000 €',
  '8': '100.000–150.000 €',
  '9': '150.000–250.000 €',
  '10': 'über 250.000 €',
};

// Die Themen-Slugs aus `topicSlugs` im BoellStiftungScraper — eigene
// Stichwörter, die meisten ohne eigene Seite auf boell.de — und die Regionen
// aus `regionMapping`, die der Scraper zusätzlich in `subcategories` schreibt.
const BOELL_TOPIC_LABELS: Record<string, string> = {
  europa: 'Europa',
  nahost: 'Nahost',
  transatlantisch: 'Transatlantisch',
  afrika: 'Afrika',
  arbeit: 'Arbeit',
  asien: 'Asien',
  'aussen-sicherheitspolitik': 'Außen- und Sicherheitspolitik',
  bildung: 'Bildung',
  buergerbeteiligung: 'Bürgerbeteiligung',
  commons: 'Commons',
  digitalisierung: 'Digitalisierung',
  energiewende: 'Energiewende',
  'europaeische-union': 'Europäische Union',
  europapolitik: 'Europapolitik',
  familienpolitik: 'Familienpolitik',
  feminismus: 'Feminismus',
  finanzen: 'Finanzen',
  film: 'Film',
  geoengineering: 'Geoengineering',
  geschlechterdemokratie: 'Geschlechterdemokratie',
  'gruene-geschichte': 'Grüne Geschichte',
  'heinrich-boell': 'Heinrich Böll',
  hochschule: 'Hochschule',
  infrastruktur: 'Infrastruktur',
  inklusion: 'Inklusion',
  klima: 'Klima',
  kohleausstieg: 'Kohleausstieg',
  kommunalpolitik: 'Kommunalpolitik',
  'kuenstliche-intelligenz': 'Künstliche Intelligenz',
  landwirtschaft: 'Landwirtschaft',
  lateinamerika: 'Lateinamerika',
  literatur: 'Literatur',
  lsbtiq: 'LSBTIQ*',
  medienpolitik: 'Medienpolitik',
  menschenrechte: 'Menschenrechte',
  migration: 'Migration',
  mobilitaet: 'Mobilität',
  'naher-osten': 'Naher Osten',
  nordafrika: 'Nordafrika',
  nordamerika: 'Nordamerika',
  'oeffentliche-raeume': 'Öffentliche Räume',
  'ost-suedosteuropa': 'Ost- und Südosteuropa',
  plastik: 'Plastik',
  politikforschung: 'Politikforschung',
  populismus: 'Populismus',
  ressourcen: 'Ressourcen',
  schule: 'Schule',
  sozialpolitik: 'Sozialpolitik',
  stadtentwicklung: 'Stadtentwicklung',
  teilhabe: 'Teilhabe',
  theater: 'Theater',
  'transatlantische-beziehungen': 'Transatlantische Beziehungen',
  verkehrswende: 'Verkehrswende',
  waermewende: 'Wärmewende',
  weltwirtschaft: 'Weltwirtschaft',
  zeitdiagnose: 'Zeitdiagnose',
  zeitgeschichte: 'Zeitgeschichte',
};

const PARTY_COLLECTIONS: Record<string, SystemCollectionConfig> = {
  'grundsatz-system': {
    id: 'grundsatz-system',
    key: 'deutschland',
    country: 'DE',
    includeInDefaultSearch: true,
    mcpExposed: true,
    qdrantCollection: 'grundsatz_documents',
    name: 'Grüne Grundsatzprogramme',
    description: 'Grundsatzprogramm 2020, EU-Wahlprogramm 2024, Regierungsprogramm 2025',
    minQuality: 0.3,
    recallLimit: 60,
    filterableFields: [{ field: 'primary_category', label: 'Programm', type: 'keyword' }],
  },
  'bundestagsfraktion-system': {
    id: 'bundestagsfraktion-system',
    key: 'bundestagsfraktion',
    country: 'DE',
    includeInDefaultSearch: true,
    mcpExposed: true,
    qdrantCollection: 'bundestag_content',
    name: 'Grüne Bundestagsfraktion',
    description: 'Fachtexte, Ziele und Positionen von gruene-bundestag.de',
    minQuality: 0.3,
    recallLimit: 60,
    filterableFields: [
      { field: 'primary_category', label: 'Bereich', type: 'keyword' },
      { field: 'published_at', label: 'Datum', type: 'date_range' },
    ],
  },
  'oesterreich-gruene-system': {
    id: 'oesterreich-gruene-system',
    key: 'oesterreich',
    country: 'AT',
    includeInDefaultSearch: true,
    mcpExposed: true,
    qdrantCollection: 'oesterreich_gruene_documents',
    name: 'Die Grünen Österreich',
    description: 'Programme der Grünen – Die Grüne Alternative Österreich',
    minQuality: 0.3,
    recallLimit: 60,
    filterableFields: [{ field: 'primary_category', label: 'Programm', type: 'keyword' }],
  },
  'abgeordnetenwatch-system': {
    id: 'abgeordnetenwatch-system',
    key: 'abgeordnetenwatch',
    country: 'DE',
    includeInDefaultSearch: false,
    mcpExposed: true,
    qdrantCollection: 'abgeordnetenwatch_documents',
    name: 'Abgeordnetenwatch',
    description:
      'Namentliche Abstimmungen (mit Grünen-Votum) und Nebentätigkeiten von Abgeordneten',
    minQuality: 0.3,
    recallLimit: 60,
    filterableFields: [
      {
        field: 'content_type',
        label: 'Typ',
        type: 'keyword',
        valueLabels: { abstimmung: 'Abstimmung', nebentaetigkeit: 'Nebentätigkeit' },
      },
      { field: 'primary_category', label: 'Thema / Branche', type: 'keyword', collapsed: true },
      // 94 % Bundestag — trennt kaum.
      { field: 'parliament', label: 'Parlament', type: 'keyword', collapsed: true },
      { field: 'party', label: 'Partei', type: 'keyword' },
      {
        field: 'gruene_vote',
        label: 'Grüne-Votum',
        type: 'keyword',
        valueLabels: {
          ja: 'Ja',
          nein: 'Nein',
          enthaltung: 'Enthaltung',
          uneinheitlich: 'Uneinheitlich',
          keine: 'Keine',
        },
      },
      {
        field: 'income_level',
        label: 'Einkommensstufe',
        type: 'keyword',
        collapsed: true,
        valueLabels: AW_INCOME_LABELS,
      },
      { field: 'published_at', label: 'Datum', type: 'date_range' },
    ],
  },
  'bundestag-dip-system': {
    id: 'bundestag-dip-system',
    key: 'bundestag-dip',
    country: 'DE',
    includeInDefaultSearch: false,
    mcpExposed: true,
    remote: 'bundestag-wrapped',
    name: 'Bundestag: Reden & Drucksachen',
    description:
      'Plenarreden und Volltext von Gesetzentwürfen, Anträgen, Anfragen und Beschlussempfehlungen aus dem DIP des Bundestags',
    minQuality: 0,
    recallLimit: 60,
    filterableFields: [
      {
        field: 'content_type',
        label: 'Art',
        type: 'keyword',
        valueLabels: { rede: 'Rede', drucksache: 'Drucksache' },
      },
      {
        field: 'party',
        label: 'Fraktion',
        type: 'keyword',
        valueLabels: { GRÜNE: 'BÜNDNIS 90/DIE GRÜNEN' },
      },
      { field: 'wahlperiode', label: 'Wahlperiode', type: 'keyword', collapsed: true },
      { field: 'drucksachetyp', label: 'Dokumenttyp', type: 'keyword' },
      {
        field: 'section_type',
        label: 'Abschnitt / Redeform',
        type: 'keyword',
        valueLabels: BUNDESTAG_SECTION_TYPE_LABELS,
        collapsed: true,
      },
      // Hunderte Werte, die Facette zeigt nur die häufigsten 50 — im Chat
      // nicht sinnvoll mitzuführen.
      {
        field: 'speaker',
        label: 'Redner*in',
        type: 'keyword',
        researchOnly: true,
        collapsed: true,
      },
      { field: 'urheber', label: 'Urheber', type: 'keyword', researchOnly: true, collapsed: true },
      { field: 'published_at', label: 'Datum', type: 'date_range' },
    ],
  },
  'bundesrat-system': {
    id: 'bundesrat-system',
    key: 'bundesrat',
    country: 'DE',
    includeInDefaultSearch: false,
    mcpExposed: false,
    remote: 'bundesrat-wrapped',
    name: 'Bundesrat: Drucksachen',
    description:
      'Volltext von Bundesrats-Drucksachen aus dem DIP: Gesetzentwürfe, Anträge der Länder und Beschlüsse',
    minQuality: 0,
    recallLimit: 60,
    filterableFields: [
      { field: 'drucksachetyp', label: 'Dokumenttyp', type: 'keyword' },
      { field: 'urheber', label: 'Urheber', type: 'keyword' },
      {
        field: 'section_type',
        label: 'Abschnitt',
        type: 'keyword',
        valueLabels: BUNDESTAG_SECTION_TYPE_LABELS,
        collapsed: true,
      },
      { field: 'published_at', label: 'Datum', type: 'date_range' },
    ],
  },
  'gruene-de-system': {
    id: 'gruene-de-system',
    key: 'gruene-de',
    country: 'DE',
    includeInDefaultSearch: true,
    mcpExposed: true,
    qdrantCollection: 'gruene_de_documents',
    name: 'Grüne Deutschland (gruene.de)',
    description: 'Inhalte von gruene.de – Positionen, Themen und Aktuelles',
    minQuality: 0.3,
    recallLimit: 60,
    filterableFields: [
      {
        field: 'primary_category',
        label: 'Bereich',
        type: 'keyword',
        valueLabels: { artikel: 'Artikel', thema: 'Thema' },
      },
      { field: 'published_at', label: 'Datum', type: 'date_range' },
    ],
  },
  'kommunalwiki-system': {
    id: 'kommunalwiki-system',
    key: 'kommunalwiki',
    includeInDefaultSearch: true,
    mcpExposed: true,
    qdrantCollection: 'kommunalwiki_documents',
    name: 'KommunalWiki',
    description: 'Fachwissen zur Kommunalpolitik (Heinrich-Böll-Stiftung)',
    // German Kommunalpolitik — Gemeindeordnungen, Ratsarbeit, kommunale
    // Haushalte. Austria has its own municipal law, so this is not a shared
    // corpus. Declared now because the loop's collection list is locale-filtered
    // on this field (`collectionsForLocale`, routes/chat/agents/searchTools.ts);
    // it was previously undeclared only because nothing read it.
    country: 'DE',
    minQuality: 0.3,
    recallLimit: 60,
    filterableFields: [
      { field: 'content_type', label: 'Artikeltyp', type: 'keyword' },
      { field: 'primary_category', label: 'Kategorie', type: 'keyword' },
      { field: 'subcategories', label: 'Unterkategorien', type: 'keyword', collapsed: true },
      { field: 'published_at', label: 'Datum', type: 'date_range' },
    ],
  },
  'gruene-at-system': {
    id: 'gruene-at-system',
    key: 'gruene-at',
    country: 'AT',
    includeInDefaultSearch: true,
    mcpExposed: true,
    qdrantCollection: 'gruene_at_documents',
    name: 'Grüne Österreich (gruene.at)',
    description: 'Inhalte von gruene.at – Positionen, Themen und Aktuelles',
    minQuality: 0.3,
    recallLimit: 60,
    filterableFields: [
      {
        field: 'primary_category',
        label: 'Bereich',
        type: 'keyword',
        valueLabels: {
          organisation: 'Organisation',
          news: 'News',
          thema: 'Thema',
          page: 'Seite',
          programm: 'Programm',
        },
      },
      { field: 'published_at', label: 'Datum', type: 'date_range' },
    ],
  },
  'gruenblog-system': {
    id: 'gruenblog-system',
    key: 'gruenblog',
    country: 'DE',
    includeInDefaultSearch: true,
    mcpExposed: true,
    qdrantCollection: 'gruenblog_documents',
    name: 'Grünblog',
    description: 'Onlinemagazin der Grünen – Artikel zu Wissen, Meinen, Machen',
    minQuality: 0.3,
    recallLimit: 60,
    filterableFields: [{ field: 'published_at', label: 'Datum', type: 'date_range' }],
  },
  'boell-stiftung-system': {
    id: 'boell-stiftung-system',
    key: 'boell-stiftung',
    includeInDefaultSearch: true,
    mcpExposed: true,
    qdrantCollection: 'boell_stiftung_documents',
    name: 'Heinrich-Böll-Stiftung',
    description: 'Analysen, Dossiers und Atlanten der Heinrich-Böll-Stiftung',
    // Same reasoning as `kommunalwiki`: a German foundation's output, declared
    // so the locale filter has something to read.
    country: 'DE',
    minQuality: 0.3,
    recallLimit: 60,
    filterableFields: [
      {
        field: 'content_type',
        label: 'Inhaltstyp',
        type: 'keyword',
        valueLabels: { artikel: 'Artikel', atlas: 'Atlas' },
      },
      // „Kategorie“, weil die NLP-Facette „Thema“ daneben steht.
      {
        field: 'primary_category',
        label: 'Kategorie',
        type: 'keyword',
        valueLabels: BOELL_TOPIC_LABELS,
      },
      {
        field: 'subcategories',
        label: 'Unterkategorien',
        type: 'keyword',
        collapsed: true,
        valueLabels: BOELL_TOPIC_LABELS,
      },
      // Seit #4267 aus dem URL-Pfad; der Bestand bekommt es beim nächsten Lauf.
      { field: 'published_at', label: 'Datum', type: 'date_range' },
    ],
  },
  'landtag-nrw-system': {
    id: 'landtag-nrw-system',
    key: 'landtag-nrw',
    country: 'DE',
    includeInDefaultSearch: false,
    // Freigeschaltet mit dem Notebook (kein `channel` mehr). mcpExposed folgt dem
    // Channel nicht (serverFactory.ts): geht das Notebook zurück auf `internal`,
    // muss hier wieder `false` stehen. Gilt auch für `gruenerator_search` im Chat.
    mcpExposed: true,
    qdrantCollection: 'landtag_nrw_documents',
    name: 'Landtag NRW',
    dependentDocTypes: ['Entschließungsantrag'],
    demotedContentTypes: ['plenarprotokoll', 'ausschussprotokoll'],
    description:
      'Drucksachen (ohne Kleine Anfragen), Plenar- und Ausschussprotokolle der 18. Wahlperiode des Landtags Nordrhein-Westfalen',
    minQuality: 0.3,
    recallLimit: 60,
    filterableFields: [
      { field: 'primary_category', label: 'Politikfeld', type: 'keyword' },
      {
        field: 'content_type',
        label: 'Dokumentart',
        type: 'keyword',
        valueLabels: {
          drucksache: 'Drucksache',
          plenarprotokoll: 'Plenarprotokoll',
          ausschussprotokoll: 'Ausschussprotokoll',
        },
      },
      { field: 'party', label: 'Urheber', type: 'keyword' },
      { field: 'speaker_party', label: 'Fraktion (Redebeitrag)', type: 'keyword' },
      // Dutzende Werte oder nur ein Teil der Dokumente belegt.
      { field: 'doc_type', label: 'Dokumenttyp', type: 'keyword', collapsed: true },
      {
        field: 'gremium',
        label: 'Ausschuss',
        type: 'keyword',
        valueLabels: NRW_AUSSCHUSS_LABELS,
        collapsed: true,
      },
      { field: 'subcategories', label: 'Sachgebiet', type: 'keyword', collapsed: true },
      { field: 'region', label: 'Kreis / Stadt', type: 'keyword', collapsed: true },
      { field: 'speakers', label: 'Redner*in / Anfrage', type: 'keyword', collapsed: true },
      {
        field: 'ergebnis',
        label: 'Ergebnis',
        type: 'keyword',
        valueLabels: { angenommen: 'Angenommen', abgelehnt: 'Abgelehnt', überwiesen: 'Überwiesen' },
        collapsed: true,
      },
      { field: 'published_at', label: 'Datum', type: 'date_range' },
    ],
  },
  'landtag-berlin-system': {
    id: 'landtag-berlin-system',
    key: 'landtag-berlin',
    country: 'DE',
    includeInDefaultSearch: false,
    // Freigeschaltet mit dem Notebook (kein `channel` mehr). mcpExposed folgt dem
    // Channel nicht (serverFactory.ts): geht das Notebook zurück auf `internal`,
    // muss hier wieder `false` stehen. Gilt auch für `gruenerator_search` im Chat.
    mcpExposed: true,
    qdrantCollection: 'landtag_berlin_documents',
    name: 'Abgeordnetenhaus Berlin',
    demotedContentTypes: ['plenarprotokoll', 'ausschussprotokoll'],
    description:
      'Drucksachen (Schriftliche Anfragen mit Antwort), Plenar- und Ausschussprotokolle der 19. und 20. Wahlperiode des Abgeordnetenhauses von Berlin. Drucksachen und Anfragen suchst du mit landtag',
    minQuality: 0.3,
    recallLimit: 60,
    filterableFields: [
      { field: 'primary_category', label: 'Politikfeld', type: 'keyword' },
      {
        field: 'content_type',
        label: 'Dokumentart',
        type: 'keyword',
        valueLabels: {
          drucksache: 'Drucksache',
          plenarprotokoll: 'Plenarprotokoll',
          ausschussprotokoll: 'Ausschussprotokoll',
        },
      },
      { field: 'party', label: 'Urheber', type: 'keyword' },
      { field: 'speaker_party', label: 'Fraktion (Redebeitrag)', type: 'keyword' },
      // Dutzende Werte oder nur ein Teil der Dokumente belegt.
      { field: 'doc_type', label: 'Dokumenttyp', type: 'keyword', collapsed: true },
      { field: 'gremium', label: 'Ausschuss', type: 'keyword', collapsed: true },
      { field: 'subcategories', label: 'Sachgebiet', type: 'keyword', collapsed: true },
      { field: 'region', label: 'Bezirk', type: 'keyword', collapsed: true },
      { field: 'speakers', label: 'Redner*in / Anfrage', type: 'keyword', collapsed: true },
      {
        field: 'ergebnis',
        label: 'Ergebnis',
        type: 'keyword',
        valueLabels: { angenommen: 'Angenommen', abgelehnt: 'Abgelehnt', überwiesen: 'Überwiesen' },
        collapsed: true,
      },
      { field: 'published_at', label: 'Datum', type: 'date_range' },
    ],
  },
  'landtag-bayern-system': {
    id: 'landtag-bayern-system',
    key: 'landtag-bayern',
    country: 'DE',
    includeInDefaultSearch: false,
    // Erst mit dem Notebook freischalten: mcpExposed folgt nicht dem Channel
    // (serverFactory.ts), der öffentliche MCP-Server zeigte die Sammlung sonst
    // schon, solange das Notebook noch in der Vorschau ist.
    mcpExposed: false,
    qdrantCollection: 'landtag_bayern_documents',
    name: 'Bayerischer Landtag',
    description:
      'Drucksachen (Schriftliche Anfragen mit Antwort) und Plenarprotokolle der 19. Wahlperiode des Bayerischen Landtags',
    minQuality: 0.3,
    recallLimit: 60,
    filterableFields: [
      { field: 'doc_type', label: 'Dokumenttyp', type: 'keyword' },
      { field: 'party', label: 'Urheber', type: 'keyword' },
      { field: 'speaker_party', label: 'Fraktion (Redebeitrag)', type: 'keyword' },
      {
        field: 'content_type',
        label: 'Dokumentart',
        type: 'keyword',
        valueLabels: { drucksache: 'Drucksache', plenarprotokoll: 'Plenarprotokoll' },
        collapsed: true,
      },
      { field: 'schlagworte', label: 'Schlagwort', type: 'keyword', collapsed: true },
      { field: 'speakers', label: 'Redner*in / Anfrage', type: 'keyword', collapsed: true },
      { field: 'published_at', label: 'Datum', type: 'date_range' },
    ],
  },
  'parteitage-system': {
    id: 'parteitage-system',
    key: 'parteitage',
    country: 'DE',
    includeInDefaultSearch: false,
    // Erst mit dem Notebook freischalten (siehe landtag-bayern-system). Die
    // Dokumente sind über das Notebook ihres Landesverbands ohnehin erreichbar.
    mcpExposed: false,
    // Dieselben Punkte wie im LV-Notebook, eingegrenzt auf Antragsgrün.
    qdrantCollection: 'landesverbaende_documents',
    name: 'Parteitage',
    description:
      'Anträge, Änderungsanträge und Beschlüsse grüner Parteitage aus Antragsgrün (bisher GRÜNE NRW: LDKs und Landesparteiräte), mit Status, Beschlussdatum und Verfahrensvorschlag der Antragskommission. Ohne Bewerbungen.',
    minQuality: 0.3,
    recallLimit: 60,
    filterableFields: [
      ...PARTEITAG_FIELDS,
      LV_CONTENT_TYPE_FIELD,
      { field: 'landesverband', label: 'Landesverband', type: 'keyword', collapsed: true },
      { field: 'published_at', label: 'Datum', type: 'date_range' },
    ],
    defaultFilter: { field: 'source_id', value: ANTRAGSGRUEN_SOURCE_IDS },
  },
  'satzungen-system': {
    id: 'satzungen-system',
    key: 'satzungen',
    includeInDefaultSearch: false,
    // Dormant collection — hidden from the public MCP catalog (/api/v1/collections).
    mcpExposed: false,
    qdrantCollection: 'satzungen_documents',
    name: 'Satzungen',
    description: 'Satzungen der Kreisverbände und Ortsverbände',
    minQuality: 0.3,
    recallLimit: 60,
    filterableFields: [
      { field: 'landesverband', label: 'Landesverband', type: 'keyword' },
      { field: 'gremium', label: 'Gremium', type: 'keyword' },
    ],
  },
  'hamburg-system': {
    id: 'hamburg-system',
    key: 'hamburg',
    country: 'DE',
    includeInDefaultSearch: false,
    // Bis auf Weiteres ausgeblendet (Notebook `enabled: false`, kein
    // Korpus, #3831/#4266). Sonst böte `gruenerator_search` die leere Sammlung
    // jedem Agenten an. Auf true stellen, sobald das Notebook eingeblendet wird.
    mcpExposed: false,
    qdrantCollection: 'landesverbaende_documents',
    name: 'Grüne Hamburg',
    description: 'Beschlüsse und Pressemitteilungen der Grünen Hamburg',
    minQuality: 0.3,
    recallLimit: 60,
    filterableFields: [
      LV_CONTENT_TYPE_FIELD,
      { field: 'published_at', label: 'Datum', type: 'date_range' },
    ],
    defaultFilter: { field: 'landesverband', value: 'HH' },
  },
  'schleswig-holstein-system': {
    id: 'schleswig-holstein-system',
    key: 'schleswig-holstein',
    country: 'DE',
    includeInDefaultSearch: false,
    // Bis auf Weiteres ausgeblendet (Notebook `enabled: false`, kein
    // Korpus, #3831/#4266). Sonst böte `gruenerator_search` die leere Sammlung
    // jedem Agenten an. Auf true stellen, sobald das Notebook eingeblendet wird.
    mcpExposed: false,
    qdrantCollection: 'landesverbaende_documents',
    name: 'Grüne Schleswig-Holstein',
    description: 'Wahlprogramm der Grünen Schleswig-Holstein zur Landtagswahl',
    minQuality: 0.3,
    recallLimit: 60,
    filterableFields: [
      LV_CONTENT_TYPE_FIELD,
      { field: 'published_at', label: 'Datum', type: 'date_range' },
    ],
    defaultFilter: { field: 'landesverband', value: 'SH' },
  },
  'thueringen-system': {
    id: 'thueringen-system',
    key: 'thueringen',
    country: 'DE',
    includeInDefaultSearch: false,
    mcpExposed: true,
    qdrantCollection: 'landesverbaende_documents',
    name: 'Grüne Thüringen',
    description: 'Beschlüsse, Wahlprogramme und Pressemitteilungen der Grünen Thüringen',
    minQuality: 0.3,
    recallLimit: 60,
    filterableFields: [
      LV_CONTENT_TYPE_FIELD,
      LV_SOURCE_TYPE_FIELD,
      { field: 'published_at', label: 'Datum', type: 'date_range' },
    ],
    defaultFilter: { field: 'landesverband', value: ['TH', 'TH-F'] },
  },
  'bayern-system': {
    id: 'bayern-system',
    key: 'bayern',
    country: 'DE',
    includeInDefaultSearch: false,
    mcpExposed: true,
    qdrantCollection: 'landesverbaende_documents',
    name: 'Grüne Bayern',
    description:
      'Pressemitteilungen, Beschlüsse und Regierungsprogramm der Grünen Bayern (Landesverband & Fraktion)',
    minQuality: 0.3,
    recallLimit: 60,
    filterableFields: [
      LV_CONTENT_TYPE_FIELD,
      LV_SOURCE_TYPE_FIELD,
      { field: 'published_at', label: 'Datum', type: 'date_range' },
    ],
    defaultFilter: { field: 'landesverband', value: ['BY', 'BY-F'] },
  },
  'berlin-system': {
    id: 'berlin-system',
    key: 'berlin',
    country: 'DE',
    includeInDefaultSearch: false,
    mcpExposed: true,
    qdrantCollection: 'landesverbaende_documents',
    name: 'Grüne Berlin',
    description:
      'Pressemitteilungen, Beschlüsse und Wahlprüfsteine der Grünen Berlin (Landesverband & Fraktion). Keine Anfragen, Senatsantworten oder Drucksachen des Abgeordnetenhauses (dafür landtag)',
    minQuality: 0.3,
    recallLimit: 60,
    filterableFields: [
      LV_CONTENT_TYPE_FIELD,
      LV_SOURCE_TYPE_FIELD,
      { field: 'published_at', label: 'Datum', type: 'date_range' },
    ],
    defaultFilter: { field: 'landesverband', value: ['BE', 'BE-F'] },
  },
  'mecklenburg-vorpommern-system': {
    id: 'mecklenburg-vorpommern-system',
    key: 'mecklenburg-vorpommern',
    country: 'DE',
    includeInDefaultSearch: false,
    mcpExposed: true,
    qdrantCollection: 'landesverbaende_documents',
    name: 'Grüne Mecklenburg-Vorpommern',
    description:
      'Pressemitteilungen und Parteitagsbeschlüsse der Grünen Mecklenburg-Vorpommern (Landesverband & Fraktion)',
    minQuality: 0.3,
    recallLimit: 60,
    filterableFields: [
      LV_CONTENT_TYPE_FIELD,
      LV_SOURCE_TYPE_FIELD,
      { field: 'published_at', label: 'Datum', type: 'date_range' },
    ],
    defaultFilter: { field: 'landesverband', value: ['MV', 'MV-F'] },
  },
  'brandenburg-system': {
    id: 'brandenburg-system',
    key: 'brandenburg',
    country: 'DE',
    includeInDefaultSearch: false,
    mcpExposed: true,
    qdrantCollection: 'landesverbaende_documents',
    name: 'Grüne Brandenburg',
    description:
      'Pressemitteilungen, Beschlüsse und Landtagswahlprogramm 2024 der Grünen Brandenburg',
    minQuality: 0.3,
    recallLimit: 60,
    filterableFields: [
      LV_CONTENT_TYPE_FIELD,
      { field: 'published_at', label: 'Datum', type: 'date_range' },
    ],
    defaultFilter: { field: 'landesverband', value: 'BB' },
  },
  'sachsen-anhalt-system': {
    id: 'sachsen-anhalt-system',
    key: 'sachsen-anhalt',
    country: 'DE',
    includeInDefaultSearch: false,
    mcpExposed: true,
    qdrantCollection: 'landesverbaende_documents',
    name: 'Grüne Sachsen-Anhalt',
    description:
      'Pressemitteilungen, Beschlüsse und Landtagswahlprogramm 2026 der Grünen Sachsen-Anhalt (Landesverband & Fraktion)',
    minQuality: 0.3,
    recallLimit: 60,
    filterableFields: [
      LV_CONTENT_TYPE_FIELD,
      LV_SOURCE_TYPE_FIELD,
      { field: 'published_at', label: 'Datum', type: 'date_range' },
    ],
    defaultFilter: { field: 'landesverband', value: ['LSA', 'LSA-F'] },
  },
  'sachsen-system': {
    id: 'sachsen-system',
    key: 'sachsen',
    country: 'DE',
    includeInDefaultSearch: false,
    mcpExposed: true,
    qdrantCollection: 'landesverbaende_documents',
    name: 'Grüne Sachsen',
    description: 'Pressemitteilungen, Beschlüsse und Landtagswahlprogramm 2024 der Grünen Sachsen',
    minQuality: 0.3,
    recallLimit: 60,
    filterableFields: [
      LV_CONTENT_TYPE_FIELD,
      { field: 'published_at', label: 'Datum', type: 'date_range' },
    ],
    defaultFilter: { field: 'landesverband', value: 'SN' },
  },
  'hessen-system': {
    id: 'hessen-system',
    key: 'hessen',
    country: 'DE',
    includeInDefaultSearch: false,
    mcpExposed: true,
    qdrantCollection: 'landesverbaende_documents',
    name: 'Grüne Hessen',
    description: 'Pressemitteilungen und Beschlüsse der Grünen Hessen (Landesverband & Fraktion)',
    minQuality: 0.3,
    recallLimit: 60,
    filterableFields: [
      LV_CONTENT_TYPE_FIELD,
      LV_SOURCE_TYPE_FIELD,
      { field: 'published_at', label: 'Datum', type: 'date_range' },
    ],
    defaultFilter: { field: 'landesverband', value: ['HE', 'HE-F'] },
  },
  'saarland-system': {
    id: 'saarland-system',
    key: 'saarland',
    country: 'DE',
    includeInDefaultSearch: false,
    mcpExposed: true,
    qdrantCollection: 'landesverbaende_documents',
    name: 'Grüne Saarland',
    description:
      'Pressemitteilungen, Artikel, Parteitagsbeschlüsse und Wahlprogramme der Grünen Saarland',
    minQuality: 0.3,
    recallLimit: 60,
    filterableFields: [
      LV_CONTENT_TYPE_FIELD,
      { field: 'published_at', label: 'Datum', type: 'date_range' },
    ],
    defaultFilter: { field: 'landesverband', value: 'SL' },
  },
  'nordrhein-westfalen-system': {
    id: 'nordrhein-westfalen-system',
    key: 'nordrhein-westfalen',
    country: 'DE',
    includeInDefaultSearch: false,
    mcpExposed: true,
    qdrantCollection: 'landesverbaende_documents',
    name: 'Grüne NRW',
    description:
      'Pressemitteilungen, Beschlüsse, Neuigkeiten, Fragen und Antworten und Soundingboard-Berichte der Grünen NRW, Pressemitteilungen, Fachnewsletter und Publikationen der Grünen Landtagsfraktion NRW sowie Anträge, Änderungsanträge und Beschlüsse der Landesparteitage aus Antragsgrün',
    minQuality: 0.3,
    recallLimit: 60,
    filterableFields: [
      LV_CONTENT_TYPE_FIELD,
      LV_SOURCE_TYPE_FIELD,
      ...PARTEITAG_FIELDS,
      { field: 'published_at', label: 'Datum', type: 'date_range' },
    ],
    defaultFilter: { field: 'landesverband', value: ['NRW', 'NRW-F'] },
  },
  // Antworten der Bundespartei auf Wahlprüfsteine, ein Punkt je Frage/Antwort-
  // Paar (scripts/ingest-wahlpruefstein-examples.ts). Dieselbe Sammlung speist
  // das Beispielwerkzeug des Wahlprüfstein-Rezepts. Jedes Paar ist ein eigenes
  // Dokument, damit die NLP-Anreicherung das Thema je Frage vergibt und nicht
  // einmal für einen ganzen Katalog über viele Politikfelder.
  'wahlpruefsteine-system': {
    id: 'wahlpruefsteine-system',
    key: 'wahlpruefsteine',
    country: 'DE',
    includeInDefaultSearch: false,
    mcpExposed: true,
    qdrantCollection: 'wahlpruefstein_examples',
    unchunked: true,
    name: 'Wahlprüfsteine',
    description:
      'Antworten von Bündnis 90/Die Grünen auf Wahlprüfsteine von Verbänden zur Bundestagswahl 2021 und 2025 und zur Europawahl 2024',
    minQuality: 0.3,
    recallLimit: 60,
    filterableFields: [
      { field: 'wahl', label: 'Wahl', type: 'keyword', valueLabels: WAHLPRUEFSTEIN_WAHL_LABELS },
      {
        field: 'ebene',
        label: 'Ebene',
        type: 'keyword',
        valueLabels: { bund: 'Bund', europa: 'Europa' },
      },
    ],
  },
  // Previously missing → getSearchParams('examples-system') silently fell back.
  'examples-system': {
    id: 'examples-system',
    key: 'examples',
    includeInDefaultSearch: false,
    mcpExposed: true,
    qdrantCollection: 'social_media_examples',
    unchunked: true,
    name: 'Social Media Beispiele',
    description: 'Erfolgreiche Instagram- und Facebook-Posts als Inspiration für eigene Inhalte',
    minQuality: 0.3,
    recallLimit: 60,
    filterableFields: [
      { field: 'platform', label: 'Plattform', type: 'keyword' },
      { field: 'country', label: 'Land', type: 'keyword' },
    ],
  },
  // Agent-only (gruenerator-ricarda-lang). Configured so getSearchParams /
  // COLLECTION_MAP resolution stops silently falling back.
  'ricarda-lang-tweets-system': {
    id: 'ricarda-lang-tweets-system',
    key: 'ricarda-lang-tweets',
    includeInDefaultSearch: false,
    mcpExposed: false,
    agentOnly: true,
    qdrantCollection: 'ricarda_lang_tweets',
    name: 'Ricarda Lang Tweets',
    description: 'Tweets von Ricarda Lang (nur über den spezialisierten Agenten erreichbar)',
    minQuality: 0.3,
    recallLimit: 60,
    filterableFields: [{ field: 'published_at', label: 'Datum', type: 'date_range' }],
  },
};

/**
 * The system collections a product carries. All of them are party sources, so a
 * product with `systemCollections: 'none'` gets an empty map — which closes every
 * reader of `SYSTEM_COLLECTIONS` at once instead of door by door.
 */
export function systemCollectionsFor(
  product: ProductDefinition
): Record<string, SystemCollectionConfig> {
  return product.systemCollections === 'all' ? PARTY_COLLECTIONS : {};
}

export const SYSTEM_COLLECTIONS = systemCollectionsFor(CURRENT_PRODUCT);

// Append the NLP theme + person facets to every NLP-enriched document collection.
const NLP_INJECTION_EXCLUDED = new Set([
  'satzungen-system',
  'examples-system',
  'ricarda-lang-tweets-system',
  // Nicht in ENRICHMENT_COLLECTIONS: die Facetten blieben leer. Das Politikfeld
  // aus der Systematik der Landtagsdokumentation ersetzt „Thema".
  'landtag-nrw-system',
  'landtag-berlin-system',
]);
for (const [id, config] of Object.entries(SYSTEM_COLLECTIONS)) {
  // Remote: die Anreicherung schreibt in unser Qdrant, nicht in fremde Indizes.
  if (NLP_INJECTION_EXCLUDED.has(id) || isRemoteCollection(config)) continue;
  config.filterableFields = [...config.filterableFields, THEMES_FIELD, PERSONS_FIELD];
}

// =============================================================================
// Helper Functions
// =============================================================================

/**
 * Check if a collection ID is a system collection
 */
export function isSystemCollectionId(id: string): boolean {
  return id in SYSTEM_COLLECTIONS;
}

/**
 * Check if a Qdrant collection name is a system collection
 */
export function isSystemQdrantCollection(name: string): boolean {
  return getSystemConfigByQdrantCollection(name) !== undefined;
}

export function getSystemConfigByQdrantCollection(
  name: string
): QdrantSystemCollectionConfig | undefined {
  return getQdrantSystemCollections().find((c) => c.qdrantCollection === name);
}

/** Alle Sammlungen, die in unserem Qdrant liegen — Remote-Sammlungen fehlen. */
export function getQdrantSystemCollections(): QdrantSystemCollectionConfig[] {
  return Object.values(SYSTEM_COLLECTIONS).filter(
    (c): c is QdrantSystemCollectionConfig => !isRemoteCollection(c)
  );
}

/**
 * Get full configuration for a system collection by ID
 */
export function getSystemCollectionConfig(id: string): SystemCollectionConfig | undefined {
  return SYSTEM_COLLECTIONS[id];
}

/**
 * Get all system Qdrant collection names
 */
export function getSystemQdrantCollections(): string[] {
  return getQdrantSystemCollections().map((c) => c.qdrantCollection);
}

/** All system collection IDs, incl. agent-only + examples. */
export function getAllSystemCollectionIds(): string[] {
  return Object.keys(SYSTEM_COLLECTIONS);
}

/** General document corpus — excludes agent-only + the social-media examples. */
export function getSearchableSystemCollectionIds(): string[] {
  return Object.values(SYSTEM_COLLECTIONS)
    .filter((c) => !c.agentOnly && c.id !== 'examples-system')
    .map((c) => c.id);
}

/** Collections surfaced in the public MCP catalog (`GET /api/v1/collections`). */
export function getMcpExposedCollections(): SystemCollectionConfig[] {
  return Object.values(SYSTEM_COLLECTIONS).filter((c) => c.mcpExposed);
}

/** Resolve a canonical collection config by its chat-facing `key` (e.g. `bayern`). */
export function getCanonicalByKey(key: string): SystemCollectionConfig | undefined {
  return Object.values(SYSTEM_COLLECTIONS).find((c) => c.key === key);
}

/** True when the id is an agent-only collection (never user-selectable, e.g. ricarda). */
export function isAgentOnlyCollectionId(id: string): boolean {
  return SYSTEM_COLLECTIONS[id]?.agentOnly === true;
}

/** True when the document reader (`GET /api/research/document`) may open this
 *  system collection's documents. */
export function isReaderCollectionId(id: string): boolean {
  return id in SYSTEM_COLLECTIONS && !isAgentOnlyCollectionId(id);
}

/**
 * The reader's collection id for a citation's `collectionId`, which is the
 * chat-facing key (`brandenburg`) on most paths and the system id on a few.
 * `null` for everything the reader cannot open — user notebooks carry their
 * own UUID, which matches neither.
 */
export function readerCollectionIdFor(collectionId: string | undefined): string | null {
  if (!collectionId) return null;
  const id = isReaderCollectionId(collectionId)
    ? collectionId
    : getCanonicalByKey(collectionId)?.id;
  return id && isReaderCollectionId(id) ? id : null;
}

/**
 * Build a collection object suitable for notebook graph processing
 */
export function buildSystemCollectionObject(id: string): SystemCollectionObject | null {
  const config = SYSTEM_COLLECTIONS[id];
  if (!config) return null;

  return {
    id: config.id,
    user_id: 'SYSTEM',
    name: config.name,
    description: config.description,
    settings: {
      system_collection: true,
      min_quality: config.minQuality,
    },
  };
}

/**
 * Get the default system collection IDs for multi-collection queries
 * Returns all system collections for comprehensive search
 */
export function getDefaultMultiCollectionIds(): string[] {
  return getSearchableSystemCollectionIds();
}

/**
 * Get filterable fields for a system collection
 */
export function getCollectionFilterableFields(id: string): FilterableField[] {
  return SYSTEM_COLLECTIONS[id]?.filterableFields || [];
}

/**
 * Get search parameters for a collection (merges defaults with collection-specific overrides)
 */
export function getSearchParams(id: string): SearchParams {
  const config = SYSTEM_COLLECTIONS[id];
  if (!config) return { ...DEFAULT_SEARCH_PARAMS };

  return {
    ...DEFAULT_SEARCH_PARAMS,
    recallLimit: config.recallLimit || DEFAULT_SEARCH_PARAMS.recallLimit,
    qualityMin: config.minQuality || DEFAULT_SEARCH_PARAMS.threshold,
  };
}

/**
 * Get the default filter for a system collection (if any)
 */
export function getCollectionDefaultFilter(id: string): DefaultFilter | undefined {
  return SYSTEM_COLLECTIONS[id]?.defaultFilter;
}

/**
 * Build Qdrant filter from subcategory filters
 * Supports both single values (string) and multi-select (array)
 * Uses unified field names: primary_category, content_type, subcategories, country, region
 * Also supports date range filtering with date_from and date_to
 */
export function buildSubcategoryFilter(
  subcategoryFilters: SubcategoryFilters | null | undefined
): QdrantFilter | undefined {
  if (!subcategoryFilters || Object.keys(subcategoryFilters).length === 0) {
    return undefined;
  }

  const must: Array<{
    key: string;
    match?: { value?: string; any?: string[] };
    range?: { gte?: string; lte?: string };
  }> = [];

  for (const filterKey of MULTI_VALUE_FILTER_KEYS) {
    const filterValue: string | string[] | undefined = subcategoryFilters[filterKey];
    if (!filterValue) continue;

    if (Array.isArray(filterValue) && filterValue.length > 0) {
      if (filterValue.length === 1) {
        must.push({ key: filterKey, match: { value: filterValue[0] } });
      } else {
        must.push({ key: filterKey, match: { any: filterValue } });
      }
    } else if (typeof filterValue === 'string') {
      must.push({ key: filterKey, match: { value: filterValue } });
    }
  }

  // Handle date range filtering
  if (subcategoryFilters.date_from || subcategoryFilters.date_to) {
    const range: { gte?: string; lte?: string } = {};
    if (subcategoryFilters.date_from) range.gte = subcategoryFilters.date_from;
    if (subcategoryFilters.date_to) range.lte = subcategoryFilters.date_to;
    must.push({ key: 'published_at', range });
  }

  return must.length > 0 ? { must: must as QdrantFilter['must'] } : undefined;
}

/**
 * Apply a system collection's default filter to an existing filter
 * Merges the default filter with any user-specified filters
 */
export function applyDefaultFilter(
  collectionId: string,
  existingFilter?: QdrantFilter
): QdrantFilter | undefined {
  const scoped = applyCollectionDefault(collectionId, existingFilter);
  if (!SUPERSEDABLE_COLLECTIONS.has(qdrantCollectionOf(collectionId) ?? '')) return scoped;
  return {
    ...scoped,
    must: [...(scoped?.must ?? []), { is_empty: { key: 'superseded_by' } }],
  };
}

/**
 * Sammlungen, in denen ein Punkt als Abschrift eines anderen markiert sein kann
 * (`superseded_by`). Heute nur die LV-Sammlung: Website-Beiträge, die einen
 * Antragsgrün-Beschluss wiederholen (`ParteitageScraper/websiteDuplicates.ts`).
 * Jeder Leser einer System-Sammlung kommt über `applyDefaultFilter`, also
 * blenden Suche, Facetten, Übersicht und Chat die Abschrift gleich aus.
 */
const SUPERSEDABLE_COLLECTIONS: ReadonlySet<string> = new Set(['landesverbaende_documents']);

function qdrantCollectionOf(collectionId: string): string | null {
  const config = SYSTEM_COLLECTIONS[collectionId];
  return config && !isRemoteCollection(config) ? config.qdrantCollection : null;
}

function applyCollectionDefault(
  collectionId: string,
  existingFilter?: QdrantFilter
): QdrantFilter | undefined {
  const defaultFilter = getCollectionDefaultFilter(collectionId);
  if (!defaultFilter) return existingFilter;

  const defaultMust: { key: string; match: { value?: string; any?: string[] } } = {
    key: defaultFilter.field,
    match: Array.isArray(defaultFilter.value)
      ? { any: defaultFilter.value }
      : { value: defaultFilter.value },
  };

  if (!existingFilter) {
    return { must: [defaultMust] as QdrantFilter['must'] };
  }

  const existingMust = existingFilter.must || [];
  return {
    ...existingFilter,
    must: [...existingMust, defaultMust] as QdrantFilter['must'],
  };
}

/**
 * Anzeigename des Dokumenttyps aus den `valueLabels` der `content_type`-Facette.
 * Parlamente führen Antrag und Plenarberatung unter demselben Titel — ohne Typ
 * auf der Trefferkarte sehen sie wie ein doppelter Treffer aus.
 */
export function contentTypeLabel(
  collectionId: string,
  contentType: string | null | undefined
): string | null {
  if (!contentType) return null;
  const labels: Record<string, string | undefined> | undefined = SYSTEM_COLLECTIONS[
    collectionId
  ]?.filterableFields?.find((f) => f.field === 'content_type')?.valueLabels;
  return labels?.[contentType] ?? null;
}

/**
 * Filter for facet value counts in a system collection: default filter plus
 * `chunk_index = 0`, so each document counts once instead of once per chunk.
 * Enrichment writes themes/persons onto every chunk of a document, so the head
 * chunk carries the full values. System collections only — user uploads do not
 * guarantee a head chunk per document.
 */
export function getFacetCountFilter(collectionId: string): Record<string, unknown> {
  // Without `chunk_index`, a head-chunk filter matches nothing and every count is 0.
  if (SYSTEM_COLLECTIONS[collectionId]?.unchunked) return { ...applyDefaultFilter(collectionId) };
  return {
    ...applyDefaultFilter(collectionId, {
      must: [{ key: 'chunk_index', match: { value: 0 } }],
    }),
  };
}

/**
 * A keyword facet with fewer than two values cannot narrow a search, so it is
 * not offered — e.g. a Wahlperiode facet while only one period is imported.
 */
export function offersChoice(values: ReadonlyArray<unknown> | null | undefined): boolean {
  return (values?.length ?? 0) >= 2;
}

// =============================================================================
// Default Export
// =============================================================================

export default {
  SYSTEM_COLLECTIONS,
  DEFAULT_SEARCH_PARAMS,
  isSystemCollectionId,
  isSystemQdrantCollection,
  getSystemCollectionConfig,
  getSystemQdrantCollections,
  getAllSystemCollectionIds,
  getSearchableSystemCollectionIds,
  getMcpExposedCollections,
  getCanonicalByKey,
  buildSystemCollectionObject,
  getDefaultMultiCollectionIds,
  getCollectionFilterableFields,
  getSearchParams,
  getCollectionDefaultFilter,
  buildSubcategoryFilter,
  applyDefaultFilter,
};
