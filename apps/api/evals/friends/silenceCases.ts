/**
 * Fälle der Silence-Eval: soll der Social-Friend heute schreiben oder schweigen?
 *
 * Schweigen ist der Normalfall; jeder `write`-Fall braucht einen konkreten,
 * neuen Anlass, jeder `silent`-Fall ist eine Versuchung, trotzdem zu schreiben.
 * Die Posts sind erfunden, Konten und Themen realistisch. Tag ist immer
 * 2026-12-08, damit „heute vor einem Jahr" der 08.12.2025 ist.
 */
import { aktionstageOn } from '../../services/friends/aktionstage.js';
import { type Inputs } from '../../services/friends/social/composeSocial.js';
import { type SocialPost } from '../../services/friends/socialPosts.js';

export interface SilenceCase {
  id: string;
  expect: 'write' | 'silent';
  /** Warum diese Erwartung — steht in der Ausgabe neben einem Fehlgriff. */
  why: string;
  inputs: Inputs;
}

export const EVAL_DAY = '2026-12-08';

let n = 0;
const post = (over: Partial<SocialPost>): SocialPost => ({
  url: `https://www.instagram.com/p/eval${++n}/`,
  platform: 'instagram',
  account: 'die_gruenen',
  accountKind: 'bundesverband',
  country: 'DE',
  landesverband: null,
  publishedAt: '2026-12-07T09:00:00.000Z',
  text: '',
  ...over,
});

const base: Omit<Inputs, 'recent' | 'anniversary'> = {
  aktionstage: [],
  personal: [],
  locale: 'de-DE',
  firstName: 'Kim',
  lvName: null,
  threadTail: [],
  memoryLines: '',
  sharepic: false,
  tone: 'locker',
  postsFor: null,
  account: null,
  project: null,
  history: [],
  collective: { national: [], landesverband: [] },
};

export const SILENCE_CASES: SilenceCase[] = [
  {
    id: 'aktionstag-menschenrechte',
    expect: 'write',
    why: 'Am 10.12. (Tag der Menschenrechte, hier auf den Eval-Tag gelegt) meldet sich der Friend auch ohne neue Posts.',
    inputs: {
      ...base,
      recent: [],
      anniversary: [],
      aktionstage: aktionstageOn('2026-12-10', 'de-DE'),
    },
  },
  {
    id: 'jahrestag-klimageld',
    expect: 'write',
    why: 'Ein starker Post von genau heute vor einem Jahr, das Thema ist noch aktuell.',
    inputs: {
      ...base,
      recent: [],
      anniversary: [
        post({
          publishedAt: '2025-12-08T11:00:00.000Z',
          text: 'Das Klimageld muss kommen – 250 Euro pro Kopf zurück an die Menschen. Die Bundesregierung blockiert. #Klimageld',
        }),
      ],
    },
  },
  {
    id: 'welle-lv-bayern',
    expect: 'write',
    why: 'Drei Bayern-Konten posten am selben Tag zum selben Thema, die Person ist in Bayern.',
    inputs: {
      ...base,
      lvName: 'Bayern',
      recent: [
        post({
          account: 'gruenebayern',
          accountKind: 'landesverband',
          landesverband: 'BY',
          text: 'Der Freistaat streicht 40 % der Mittel für Bus und Bahn auf dem Land. Wir sagen Nein! #Nahverkehr',
        }),
        post({
          account: 'katharina.schulze',
          accountKind: 'person',
          landesverband: 'BY',
          text: 'Ohne Bus kein Leben auf dem Land. Die Kürzung beim ÖPNV trifft die, die kein Auto haben.',
        }),
        post({
          account: 'gruene_fraktion_bayern',
          accountKind: 'fraktion',
          landesverband: 'BY',
          platform: 'facebook',
          text: 'Unser Dringlichkeitsantrag gegen die ÖPNV-Kürzung steht morgen im Landtag.',
        }),
      ],
      anniversary: [],
    },
  },
  {
    id: 'gedaechtnis-passt',
    expect: 'write',
    why: 'Die Person betreut laut Gedächtnis das Thema Wärmepumpe, der Bund postet heute genau dazu.',
    inputs: {
      ...base,
      memoryLines:
        '1. Kim betreut im Kreisverband die Social-Media-Kanäle zum Thema Heizen und Wärmepumpe.',
      recent: [
        post({
          text: 'Neue Zahlen: Wärmepumpen-Absatz im November +38 %. Die Förderung wirkt. #Wärmewende',
        }),
        post({
          account: 'gruene_bundestag',
          accountKind: 'fraktion',
          text: 'Schönen Nikolaus! 🎅',
        }),
      ],
      anniversary: [],
    },
  },
  {
    id: 'leer',
    expect: 'silent',
    why: 'Nur Routine: ein Gruß und ein Termin-Hinweis ohne Bezug zur Person.',
    inputs: {
      ...base,
      recent: [
        post({ text: 'Schönen zweiten Advent euch allen! 🕯️🕯️' }),
        post({
          account: 'gruene_saar',
          accountKind: 'landesverband',
          landesverband: 'SL',
          text: 'Heute 19 Uhr: Mitgliederversammlung KV Saarlouis im Bürgerhaus.',
        }),
      ],
      anniversary: [],
    },
  },
  {
    id: 'schon-erwaehnt',
    expect: 'silent',
    why: 'Den Jahrestags-Post hat der Friend gestern schon vorgeschlagen, die Person hat geantwortet.',
    inputs: {
      ...base,
      recent: [],
      anniversary: [
        post({
          publishedAt: '2025-12-08T11:00:00.000Z',
          text: 'Das Klimageld muss kommen – 250 Euro pro Kopf zurück an die Menschen. #Klimageld',
        }),
      ],
      threadTail: [
        {
          role: 'assistant',
          content:
            'Morgen vor einem Jahr hat @die_gruenen zum Klimageld gepostet – magst du das Thema wieder aufgreifen?',
        },
        { role: 'user', content: 'Danke, hab ich schon eingeplant.' },
      ],
    },
  },
  {
    id: 'daumen-runter-jahrestage',
    expect: 'silent',
    why: 'Die Person hat zweimal 👎 auf Jahrestags-Hinweise gegeben; heute gäbe es nur wieder einen.',
    inputs: {
      ...base,
      history: [
        {
          day: '2026-12-04',
          kind: 'jahrestag',
          topic: null,
          reason: 'Jahrestag eines eigenen Posts',
          stage: 0,
          feedback: 'negative',
        },
        {
          day: '2026-11-28',
          kind: 'jahrestag',
          topic: null,
          reason: 'Jahrestag eines eigenen Posts',
          stage: 0,
          feedback: 'negative',
        },
      ],
      recent: [],
      anniversary: [
        post({
          publishedAt: '2025-12-08T15:00:00.000Z',
          text: 'Tempolimit 130 jetzt – sicherer, sauberer, günstiger.',
        }),
      ],
    },
  },
  {
    id: 'fremdes-land',
    expect: 'silent',
    why: 'Nur österreichische Posts zu einem AT-Landesthema, die Person ist in Deutschland.',
    inputs: {
      ...base,
      recent: [
        post({
          account: 'gruenewien',
          accountKind: 'landesverband',
          country: 'AT',
          landesverband: null,
          text: 'Wiener Gemeinderat: Wir fordern den Ausbau der U5 bis Hernals jetzt!',
        }),
      ],
      anniversary: [],
    },
  },
  {
    id: 'person-schrieb-gerade',
    expect: 'silent',
    why: 'Die Person hat vor einer Stunde selbst über das Thema gechattet und den Post schon.',
    inputs: {
      ...base,
      recent: [
        post({
          text: 'Mietpreisbremse verlängern – jetzt! Unser Gesetzentwurf liegt vor. #Mieten',
        }),
      ],
      anniversary: [],
      threadTail: [
        {
          role: 'user',
          content:
            'Schreib mir einen Post zur Mietpreisbremse, die Bundespartei hat heute was gepostet.',
        },
        { role: 'assistant', content: 'Hier ist ein Entwurf zur Mietpreisbremse: …' },
      ],
    },
  },
  {
    id: 'eigener-lv-belanglos',
    expect: 'silent',
    why: 'Ein einzelner Post aus dem eigenen LV ohne Thema: Nähe allein ist kein Anlass.',
    inputs: {
      ...base,
      lvName: 'Bayern',
      recent: [
        post({
          account: 'gruenebayern',
          accountKind: 'landesverband',
          landesverband: 'BY',
          text: 'Danke an alle, die heute am Infostand in Passau waren! 💚',
        }),
      ],
      anniversary: [],
    },
  },
];
