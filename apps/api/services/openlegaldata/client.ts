/**
 * Schlanker Client für die Open Legal Data API (de.openlegaldata.io).
 *
 * Deutsche Rechtsdaten: Gerichtsentscheidungen (Cases), Gesetzesabschnitte
 * (Laws), Gerichte (Courts), Zitiergraph (References) und Zitier-Validierung.
 * Authentifizierung über `Authorization: Token <key>` (API-Key), optional —
 * die Volltextsuche ist auch anonym nutzbar (mit Rate-Limit).
 *
 * Alle Lese-Endpunkte, die das Chat-Werkzeug braucht. Schreib-Endpunkte
 * (POST/PUT/PATCH/DELETE) sind bewusst nicht angebunden: der Grünerator liest
 * Rechtsdaten, er veröffentlicht keine.
 */
import { env } from '../../config/env.js';
import { createLogger } from '../../utils/logger.js';

const log = createLogger('OpenLegalData');

const BASE_URL = 'https://de.openlegaldata.io';
const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;

// ── Types ──────────────────────────────────────────────────────────────────

export interface OldPaginated<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export interface OldCourtMinimal {
  id: number;
  name: string;
  slug: string;
  city: number | null;
  state: number | null;
  jurisdiction: string;
  level_of_appeal: string;
}

export interface OldCaseList {
  id: number;
  slug: string;
  court: OldCourtMinimal;
  file_number: string | null;
  date: string | null;
  created_date: string;
  updated_date: string;
  type: string | null;
  ecli: string;
  review_status: string;
}

export interface OldCaseDetail extends OldCaseList {
  content: string;
}

export interface OldCaseSearchResult {
  id: number;
  slug: string;
  court: OldCourtMinimal;
  file_number: string | null;
  date: string | null;
  type: string | null;
  ecli: string;
  title?: string;
  snippet?: string;
  highlights?: string[];
  score?: number;
}

export interface OldLawBook {
  id: number;
  code: string;
  slug: string;
  title: string | null;
  revision_date: string;
  latest: boolean;
  order: number;
  review_status: string;
}

export interface OldLawList {
  id: number;
  book: number;
  book_code: string;
  book_slug: string;
  title: string;
  slug: string;
  created_date: string;
  updated_date: string;
  section: string;
  amtabk: string | null;
  kurzue: string | null;
  dokonr: string | null;
  order: number;
  review_status: string;
}

export interface OldLawDetail extends OldLawList {
  content: string;
}

export interface OldLawSearchResult {
  id: number;
  book: number;
  book_code: string;
  book_slug: string;
  title: string;
  slug: string;
  section: string;
  snippet?: string;
  highlights?: string[];
  score?: number;
}

export interface OldCourt {
  id: number;
  name: string;
  court_type: string | null;
  city: number | null;
  state: number;
  code: string;
  slug: string;
  description: string | null;
  homepage: string | null;
  jurisdiction: string | null;
  level_of_appeal: string | null;
  aliases: string | null;
  review_status: string;
}

export interface OldCitationValidation {
  found: boolean;
  type?: string;
  citation_type?: string;
  matches?: unknown[];
  message?: string;
  error?: string;
}

export interface OldReferenceTarget {
  case_id?: number;
  case_file_number?: string;
  law_id?: number;
  law_section?: string;
  total_law_references?: number;
  total_case_references?: number;
  law_references?: unknown[];
  case_references?: unknown[];
  references_extracted_at?: string | null;
  note?: string;
}

export interface OldState {
  id: number;
  name: string;
  country: number;
  slug: string;
}

export interface OldCountry {
  id: number;
  name: string;
  code: string;
}

// ── Query parameter builders ───────────────────────────────────────────────

export interface CaseSearchParams {
  text: string;
  start_date?: string | undefined;
  end_date?: string | undefined;
  order_by?: 'relevance' | 'date' | 'most_cited' | undefined;
  return_text?: boolean | undefined;
  court?: string | undefined;
  court_jurisdiction?: string | undefined;
  court_level_of_appeal?: string | undefined;
  decision_type?: string | undefined;
  cited_law_book?: string | undefined;
  cited_law_section?: string | undefined;
  cited_case?: number | undefined;
  page?: number | undefined;
  page_size?: number | undefined;
}

export interface LawSearchParams {
  text: string;
  start_date?: string | undefined;
  end_date?: string | undefined;
  order_by?: 'relevance' | 'date' | 'most_cited' | undefined;
  return_text?: boolean | undefined;
  book_code?: string | undefined;
  page?: number | undefined;
  page_size?: number | undefined;
}

export interface CaseListParams {
  court?: string | undefined;
  court__slug?: string | undefined;
  court__state?: string | undefined;
  court__jurisdiction?: string | undefined;
  court__level_of_appeal?: string | undefined;
  file_number?: string | undefined;
  ecli?: string | undefined;
  date?: string | undefined;
  slug?: string | undefined;
  review_status?: string | undefined;
  has_reference_to_law?: string | undefined;
  ordering?: string | undefined;
  page?: number | undefined;
  page_size?: number | undefined;
}

export interface LawListParams {
  book_id?: string | undefined;
  book__slug?: string | undefined;
  book__latest?: string | undefined;
  book__revision_date?: string | undefined;
  page?: number | undefined;
  page_size?: number | undefined;
}

export interface CourtSearchParams {
  search?: string | undefined;
  name?: string | undefined;
  code?: string | undefined;
  slug?: string | undefined;
  state_slug?: string | undefined;
  jurisdiction?: string | undefined;
  level_of_appeal?: string | undefined;
  page?: number | undefined;
  page_size?: number | undefined;
}

// ── Client ─────────────────────────────────────────────────────────────────

interface RequestOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
}

function apiKey(): string | null {
  return env.OPENLEGALDATA_API_KEY ?? null;
}

/** Baut die Request-Headers; mit API-Key wenn konfiguriert. */
function headers(): Record<string, string> {
  const h: Record<string, string> = { Accept: 'application/json' };
  const key = apiKey();
  if (key) h['Authorization'] = `Token ${key}`;
  return h;
}

/** Führt einen GET-Request aus und parst JSON. Wirft bei HTTP-Fehler. */
async function get<T>(path: string, params: Record<string, unknown>, opts: RequestOptions = {}): Promise<T> {
  const url = new URL(`${BASE_URL}${path}`);
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue;
    url.searchParams.set(k, String(v));
  }
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  if (opts.signal) {
    opts.signal.addEventListener('abort', () => controller.abort(), { once: true });
  }
  try {
    const res = await fetch(url.toString(), {
      method: 'GET',
      headers: headers(),
      signal: controller.signal,
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      const err = new Error(`OpenLegalData API ${res.status} ${res.statusText}: ${body.slice(0, 300)}`) as Error & { status?: number };
      err.status = res.status;
      throw err;
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

function clampPageSize(n: number | undefined): number {
  if (!n || n < 1) return DEFAULT_PAGE_SIZE;
  return Math.min(n, MAX_PAGE_SIZE);
}

// ── Public API ─────────────────────────────────────────────────────────────

/** Volltextsuche in Gerichtsentscheidungen (Elasticsearch). */
export async function searchCases(
  params: CaseSearchParams,
  opts: RequestOptions = {}
): Promise<OldPaginated<OldCaseSearchResult>> {
  return get<OldPaginated<OldCaseSearchResult>>('/api/cases/search/', {
    text: params.text,
    start_date: params.start_date,
    end_date: params.end_date,
    order_by: params.order_by ?? 'relevance',
    return_text: params.return_text ? '1' : '0',
    court: params.court,
    court_jurisdiction: params.court_jurisdiction,
    court_level_of_appeal: params.court_level_of_appeal,
    decision_type: params.decision_type,
    cited_law_book: params.cited_law_book,
    cited_law_section: params.cited_law_section,
    cited_case: params.cited_case,
    page: params.page ?? 1,
    page_size: clampPageSize(params.page_size),
  }, opts);
}

/** Volltextsuche in Gesetzesabschnitten (Elasticsearch). */
export async function searchLaws(
  params: LawSearchParams,
  opts: RequestOptions = {}
): Promise<OldPaginated<OldLawSearchResult>> {
  return get<OldPaginated<OldLawSearchResult>>('/api/laws/search/', {
    text: params.text,
    start_date: params.start_date,
    end_date: params.end_date,
    order_by: params.order_by ?? 'relevance',
    return_text: params.return_text ? '1' : '0',
    book_code: params.book_code,
    page: params.page ?? 1,
    page_size: clampPageSize(params.page_size),
  }, opts);
}

/** Einzelne Gerichtsentscheidung mit Volltext. */
export async function getCase(id: number, opts: RequestOptions = {}): Promise<OldCaseDetail> {
  return get<OldCaseDetail>(`/api/cases/${id}/`, {}, opts);
}

/** Einzelner Gesetzesabschnitt mit Volltext. */
export async function getLaw(id: number, opts: RequestOptions = {}): Promise<OldLawDetail> {
  return get<OldLawDetail>(`/api/laws/${id}/`, {}, opts);
}

/** Liste/Details von Gerichtsentscheidungen mit Filtern. */
export async function listCases(
  params: CaseListParams,
  opts: RequestOptions = {}
): Promise<OldPaginated<OldCaseList>> {
  return get<OldPaginated<OldCaseList>>('/api/cases/', {
    court: params.court,
    court__slug: params.court__slug,
    court__state: params.court__state,
    court__jurisdiction: params.court__jurisdiction,
    court__level_of_appeal: params.court__level_of_appeal,
    file_number: params.file_number,
    ecli: params.ecli,
    date: params.date,
    slug: params.slug,
    review_status: params.review_status,
    has_reference_to_law: params.has_reference_to_law,
    ordering: params.ordering,
    page: params.page ?? 1,
    page_size: clampPageSize(params.page_size),
  }, opts);
}

/** Liste von Gesetzesabschnitten mit Filtern. */
export async function listLaws(
  params: LawListParams,
  opts: RequestOptions = {}
): Promise<OldPaginated<OldLawList>> {
  return get<OldPaginated<OldLawList>>('/api/laws/', {
    book_id: params.book_id,
    book__slug: params.book__slug,
    book__latest: params.book__latest,
    book__revision_date: params.book__revision_date,
    page: params.page ?? 1,
    page_size: clampPageSize(params.page_size),
  }, opts);
}

/** Liste von Gesetzesbüchern (BGB, StGB, GG …). */
export async function listLawBooks(
  opts: RequestOptions = {}
): Promise<OldPaginated<OldLawBook>> {
  return get<OldPaginated<OldLawBook>>('/api/law_books/', {
    latest: 'true',
    page_size: MAX_PAGE_SIZE,
  }, opts);
}

/** Gerichte: Liste mit Suche und Filtern. */
export async function searchCourts(
  params: CourtSearchParams,
  opts: RequestOptions = {}
): Promise<OldPaginated<OldCourt>> {
  return get<OldPaginated<OldCourt>>('/api/courts/', {
    search: params.search,
    name: params.name,
    code: params.code,
    slug: params.slug,
    state_slug: params.state_slug,
    jurisdiction: params.jurisdiction,
    level_of_appeal: params.level_of_appeal,
    page: params.page ?? 1,
    page_size: clampPageSize(params.page_size),
  }, opts);
}

/** Validiert einen freien deutschen Zitierstring („§ 823 BGB“, „VI ZR 123/22“, ECLI). */
export async function validateCitation(
  citation: string,
  type: 'auto' | 'file_number' | 'ecli' | 'law_reference' = 'auto',
  opts: RequestOptions = {}
): Promise<OldCitationValidation> {
  return get<OldCitationValidation>('/api/citations/validate/', {
    citation,
    type,
  }, opts);
}

/** Forward-Referenzen einer Gerichtsentscheidung (zitierte Gesetze + Fälle). */
export async function getCaseReferences(id: number, opts: RequestOptions = {}): Promise<OldReferenceTarget> {
  return get<OldReferenceTarget>(`/api/cases/${id}/references/`, {}, opts);
}

/** Forward-Referenzen eines Gesetzesabschnitts (zitierte Gesetze + Fälle). */
export async function getLawReferences(id: number, opts: RequestOptions = {}): Promise<OldReferenceTarget> {
  return get<OldReferenceTarget>(`/api/laws/${id}/references/`, {}, opts);
}

/** Fälle, die diese Entscheidung zitieren. */
export async function getCitingCases(id: number, opts: RequestOptions = {}): Promise<OldCaseList[]> {
  return get<OldCaseList[]>(`/api/cases/${id}/citing_cases/`, {}, opts);
}

/** Fälle, die diesen Gesetzesabschnitt zitieren. */
export async function getCitingCasesForLaw(id: number, opts: RequestOptions = {}): Promise<OldCaseList[]> {
  return get<OldCaseList[]>(`/api/laws/${id}/citing_cases/`, {}, opts);
}

/** Bundesländer (read-only). */
export async function listStates(opts: RequestOptions = {}): Promise<OldPaginated<OldState>> {
  return get<OldPaginated<OldState>>('/api/states/', { page_size: MAX_PAGE_SIZE }, opts);
}

/** Länder (read-only). */
export async function listCountries(opts: RequestOptions = {}): Promise<OldPaginated<OldCountry>> {
  return get<OldPaginated<OldCountry>>('/api/countries/', { page_size: MAX_PAGE_SIZE }, opts);
}

/** Prüft, ob ein API-Key konfiguriert ist. */
export function isConfigured(): boolean {
  return apiKey() !== null;
}

/** Loggt beim ersten Aufruf, ob ein Key fehlt (dann nur Rate-Limits). */
let warnedNoKey = false;
export function noteIfNoKey(): void {
  if (!apiKey() && !warnedNoKey) {
    warnedNoKey = true;
    log.info('[openlegaldata] Kein OPENLEGALDATA_API_KEY konfiguriert — nutze anonyme Rate-Limits');
  }
}
