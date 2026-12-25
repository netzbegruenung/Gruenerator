export type BriefingLocale = 'de-DE' | 'de-AT';

/** Eine Zeile des geteilten Lagebilds. `url` stammt immer aus der Eingabe. */
export interface LagebildItem {
  kind: 'partei' | 'welt';
  /** Monitor-Thema der Quelle (z. B. `klima`), bei Partei-Zeilen null. */
  topic: string | null;
  text: string;
  url: string;
  source: string;
}

export interface Lagebild {
  locale: 'de' | 'at';
  generatedAt: string;
  items: LagebildItem[];
}

export interface LvNewsItem {
  title: string;
  url: string;
  sourceName: string;
  /** `YYYY-MM-DD` */
  day: string;
}
