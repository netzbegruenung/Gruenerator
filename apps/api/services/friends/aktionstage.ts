/**
 * Feste Gedenk- und Aktionstage, an denen der Social-Friend sich meldet.
 *
 * Ausgewählt nach dem, was die Konten in `social_media_examples` tatsächlich
 * aufgreifen (Auszählung 19.12.2026 über 4.098 Posts von 47 Konten): der 25.11.
 * kam bei 15 Konten vor, der 09.11. bei 8, Tag der Deutschen Einheit, IDAHOBIT
 * und Tag der Menschenrechte bei 4–5. Dazu die Tage, die in einer Grünen-Redaktion
 * immer im Plan stehen (Frauentag, Holocaust-Gedenktag, Tag der Arbeit), auch wenn
 * der Bestand sie kaum enthält — er deckt kein ganzes Jahr ab.
 *
 * Nur Tage mit festem Datum. CSD (je Stadt), Advent und Klimastreiks wandern und
 * stehen deshalb nicht hier; sie kommen über die neuen Posts als Welle.
 *
 * Bis die Sammlung ein ganzes Jahr datierter Posts trägt, ist diese Liste die
 * einzige Quelle für „heute ist ein Anlass" ohne neue Posts. Der Jahrestag-Weg
 * (`proactiveAnniversaryWindow`) greift frühestens ab dem 14.11.2027.
 */
type FriendLocale = 'de-DE' | 'de-AT';

export interface Aktionstag {
  /** `MM-DD` */
  date: string;
  name: string;
  audience: FriendLocale | 'all';
  /** Ein Satz, worum es geht; nur Unstrittiges, das Modell baut darauf auf. */
  hint: string;
}

export const AKTIONSTAGE: readonly Aktionstag[] = [
  {
    date: '01-27',
    name: 'Holocaust-Gedenktag',
    audience: 'all',
    hint: 'Gedenken an die Opfer des Nationalsozialismus, Jahrestag der Befreiung von Auschwitz.',
  },
  {
    date: '03-08',
    name: 'Internationaler Frauentag',
    audience: 'all',
    hint: 'Gleichstellung, gleiche Bezahlung, Schutz vor Gewalt.',
  },
  {
    date: '05-01',
    name: 'Tag der Arbeit',
    audience: 'all',
    hint: 'Gute Arbeit, faire Löhne, Mitbestimmung.',
  },
  {
    date: '05-17',
    name: 'IDAHOBIT (Tag gegen Homo-, Bi-, Inter- und Transfeindlichkeit)',
    audience: 'all',
    hint: 'Sichtbarkeit und Schutz queerer Menschen.',
  },
  {
    date: '06-20',
    name: 'Weltflüchtlingstag',
    audience: 'all',
    hint: 'Schutz für Geflüchtete, Humanität, Integration.',
  },
  {
    date: '08-12',
    name: 'Internationaler Tag der Jugend',
    audience: 'all',
    hint: 'Junge Menschen, ihre Zukunft und ihre Stimme in der Politik.',
  },
  {
    date: '09-20',
    name: 'Weltkindertag',
    audience: 'de-DE',
    hint: 'Kinderrechte, Kinderarmut, gute Kitas und Schulen.',
  },
  {
    date: '10-03',
    name: 'Tag der Deutschen Einheit',
    audience: 'de-DE',
    hint: 'Deutsche Einheit, Zusammenhalt zwischen Ost und West.',
  },
  {
    date: '10-17',
    name: 'Internationaler Tag zur Beseitigung der Armut',
    audience: 'all',
    hint: 'Armut bekämpfen, soziale Sicherheit.',
  },
  {
    date: '10-26',
    name: 'Nationalfeiertag',
    audience: 'de-AT',
    hint: 'Österreichs Nationalfeiertag: Neutralität, Demokratie, Zusammenhalt.',
  },
  {
    date: '11-09',
    name: 'Gedenken an die Novemberpogrome 1938',
    audience: 'all',
    hint: 'Erinnern an die Pogrome gegen Jüdinnen und Juden, Haltung gegen Antisemitismus heute.',
  },
  {
    date: '11-09',
    name: 'Jahrestag des Mauerfalls 1989',
    audience: 'de-DE',
    hint: 'Friedliche Revolution, Freiheit, Demokratie.',
  },
  {
    date: '11-25',
    name: 'Internationaler Tag gegen Gewalt an Frauen (Orange the World)',
    audience: 'all',
    hint: 'Gewalt gegen Frauen und Femizide beenden, Schutz und Hilfe ausbauen.',
  },
  {
    date: '12-05',
    name: 'Internationaler Tag des Ehrenamts',
    audience: 'all',
    hint: 'Dank an Ehrenamtliche, Engagement vor Ort.',
  },
  {
    date: '12-10',
    name: 'Tag der Menschenrechte',
    audience: 'all',
    hint: 'Allgemeine Erklärung der Menschenrechte, Menschenrechte verteidigen.',
  },
  {
    date: '12-24',
    name: 'Heiligabend',
    audience: 'all',
    hint: 'Weihnachtsgruß, Dank fürs Jahr, Zusammenhalt.',
  },
  {
    date: '12-31',
    name: 'Silvester',
    audience: 'all',
    hint: 'Rückblick aufs Jahr und Ausblick, Dank an alle, die mitgemacht haben.',
  },
];

/** Die Aktionstage eines `YYYY-MM-DD`-Tags für ein Land. */
export function aktionstageOn(day: string, locale: FriendLocale): Aktionstag[] {
  const md = day.slice(5);
  return AKTIONSTAGE.filter(
    (a) => a.date === md && (a.audience === 'all' || a.audience === locale)
  );
}
