/**
 * Invented Wrapped stories for local development: `scripts/seed-dev-wrapped.ts`
 * writes them, `wrapped.vitest.ts` checks they still match the contract. The
 * numbers are made up — never seed them anywhere but a local database.
 */
import {
  WRAPPED_EDITION,
  type LandesverbandId,
  type WrappedLv,
  type WrappedPlatform,
} from '@gruenerator/contracts';

import { editionMonths } from './lvWrapped.js';

const computedAt = '2026-12-01T06:00:00.000Z';

export const DEV_PLATFORM: WrappedPlatform = {
  edition: WRAPPED_EDITION.id,
  computedAt,
  works: [
    { kind: 'chat_messages', count: 412_380 },
    { kind: 'chats', count: 61_204 },
    { kind: 'documents', count: 18_532 },
    { kind: 'designs', count: 9_871 },
    { kind: 'ai_images', count: 7_440 },
    { kind: 'notebooks', count: 1_212 },
    { kind: 'podcasts', count: 318 },
  ],
  year: {
    requests: 85_344,
    activeUsers: 2_914,
    monthly: editionMonths().map((month, i) => ({
      month,
      chat: [0, 44, 969, 3_676, 4_728, 7_008, 6_193, 6_705, 8_553, 10_446, 13_730][i] ?? 0,
      generators: [8_116, 6_880, 5_860, 1_823, 597, 16][i] ?? 0,
    })),
    formats: [
      { format: 'chat', count: 58_900 },
      { format: 'social', count: 16_170 },
      { format: 'universal', count: 2_517 },
      { format: 'notebook', count: 1_980 },
      { format: 'antrag', count: 1_752 },
      { format: 'eigener', count: 1_090 },
      { format: 'text_improver', count: 988 },
      { format: 'rede', count: 815 },
    ],
    // Rough fold of the prod intent/tool counts of 03.12.2026.
    tools: [
      { tool: 'parteiwissen', count: 14_800 },
      { tool: 'websuche', count: 6_100 },
      { tool: 'sharepic', count: 3_400 },
      { tool: 'webseite', count: 1_900 },
      { tool: 'bild', count: 1_150 },
      { tool: 'dokument', count: 1_120 },
      { tool: 'zusammenfassung', count: 760 },
      { tool: 'rechnen', count: 450 },
      { tool: 'video', count: 300 },
      { tool: 'praesentation', count: 110 },
    ],
    tiers: [
      { top: 1, minRequests: 610 },
      { top: 5, minRequests: 180 },
      { top: 10, minRequests: 92 },
      { top: 25, minRequests: 31 },
      { top: 50, minRequests: 9 },
    ],
    footprint: { energyWh: 1_100_000, emissionsG: 260_000 },
  },
  usage: {
    since: WRAPPED_EDITION.usageFrom,
    activeUsers: 8_412,
    requests: 1_284_000,
    images: 7_440,
    transcriptions: 3_910,
    searches: 96_300,
    byFeature: [
      { feature: 'chat', requests: 812_000 },
      { feature: 'notebook', requests: 201_000 },
      { feature: 'sharepic', requests: 98_000 },
      { feature: 'docs', requests: 61_000 },
      { feature: 'search', requests: 40_000 },
    ],
    energyWh: 412_000,
    emissionsG: 98_300,
    measuredShare: 0.41,
  },
  quizzes: {
    feature: { kind: 'pick', options: ['notebook', 'chat', 'sharepic', 'docs'], answer: 1 },
    energy: { kind: 'estimate', options: [110_000, 1_100_000, 11_000_000, 110_000_000], answer: 1 },
    format: null,
    tool: { kind: 'pick', options: ['bild', 'sharepic', 'dokument', 'zusammenfassung'], answer: 1 },
  },
};

function monthly(counts: number[]): WrappedLv['monthly'] {
  return editionMonths().map((month, i) => ({ month, count: counts[i] ?? 0 }));
}

function lv(
  lvId: LandesverbandId,
  name: string,
  counts: number[],
  terms: string[],
  persons: string[]
): WrappedLv {
  const months = monthly(counts);
  const dated = months.reduce((sum, m) => sum + m.count, 0);
  const strongest = months.reduce((a, b) => (b.count > a.count ? b : a));
  const others = months.map((m) => m.month).filter((m) => m !== strongest.month);
  return {
    edition: WRAPPED_EDITION.id,
    computedAt,
    lvId,
    name,
    totals: {
      documents: dated + 12,
      dated,
      party: Math.round(dated * 0.3),
      fraktion: Math.round(dated * 0.7) + 12,
    },
    monthly: months,
    strongestMonth: { month: strongest.month, count: strongest.count },
    busiestDay: { day: `${strongest.month}-14`, count: 9 },
    topics: [
      { topic: 'mobilitaet', count: Math.round(dated * 0.22), share: 0.22, baselineShare: 0.14 },
      { topic: 'klima', count: Math.round(dated * 0.18), share: 0.18, baselineShare: 0.17 },
      { topic: 'wohnen', count: Math.round(dated * 0.12), share: 0.12, baselineShare: 0.08 },
      { topic: 'bildung', count: Math.round(dated * 0.1), share: 0.1, baselineShare: 0.11 },
      { topic: 'soziales', count: Math.round(dated * 0.08), share: 0.08, baselineShare: 0.09 },
    ],
    standout: { topic: 'mobilitaet', share: 0.22, baselineShare: 0.14 },
    terms: terms.map((word, i) => ({ word, count: 40 - i * 4, lift: 6 - i * 0.5 })),
    persons: persons.map((person, i) => ({ person, count: 30 - i * 5 })),
    match: null,
    quizzes: {
      month: {
        kind: 'pick',
        options: [others[1] ?? '', strongest.month, others[5] ?? '', others[8] ?? ''],
        answer: 1,
      },
      topic: { kind: 'pick', options: ['klima', 'mobilitaet', 'wohnen', 'bildung'], answer: 1 },
      term: {
        kind: 'pick',
        options: ['werft', terms[0] ?? 'radweg', 'braunkohle', 'alm'],
        answer: 1,
      },
      match: null,
    },
  };
}

export const DEV_LV_STORIES: WrappedLv[] = [
  lv(
    'berlin',
    'Grüne Berlin',
    [42, 38, 51, 47, 39, 44, 28, 33, 61, 55, 49],
    ['radweg', 'kiez', 'mietendeckel', 'bvg', 'clubkultur'],
    ['Nina Stahr', 'Philmon Ghirmai', 'Bettina Jarasch']
  ),
  lv(
    'nordrhein-westfalen',
    'Grüne NRW',
    [61, 58, 72, 66, 70, 64, 41, 45, 80, 77, 69],
    ['strukturwandel', 'rheinisches revier', 'kita', 'tagebau'],
    ['Mona Neubaur', 'Tim Achtermeyer']
  ),
];

// Each other's twin, so the match slide (and its quiz in Berlin) shows locally.
const [berlin, nrw] = DEV_LV_STORIES;
if (berlin && nrw) {
  berlin.match = {
    lvId: nrw.lvId,
    name: nrw.name,
    similarity: 0.82,
    shared: ['mobilitaet', 'wohnen'],
    words: ['radverkehr', 'mietpreisbremse'],
  };
  nrw.match = {
    lvId: berlin.lvId,
    name: berlin.name,
    similarity: 0.82,
    shared: ['mobilitaet'],
    words: [],
  };
  berlin.quizzes.match = {
    kind: 'pick',
    options: ['hessen', 'nordrhein-westfalen', 'bayern', 'sachsen'],
    answer: 1,
  };
}
