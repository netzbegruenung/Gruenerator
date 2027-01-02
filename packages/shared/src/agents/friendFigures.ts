import { type FriendId } from '@gruenerator/contracts';

/**
 * Die Tiere der Friends als SVG-Inhalt (viewBox 0 0 120 120), im Stil der
 * Modell-Tiere (`packages/chat/src/lib/modelAnimals/animalSvgs.ts`). Eine Quelle
 * für Web (Inhalt eines `<svg>`) und App (`SvgXml`), deshalb nur Formen, die
 * react-native-svg kennt: keine Klassen, kein `clip-path`.
 */

/** Spatz mit Federtolle und grünem Halstuch: Soli, der Social-Media-Friend. */
const spatz =
  '<path d="M20 120c0-20 16-32 40-32s40 12 40 32Z" fill="#a9643a"/><path d="M59 20C50 18 47 11 49 5c6 1 10 5 11 10 2-5 6-8 11-8 1 6-3 12-10 14Z" fill="#a9643a"/><circle cx="60" cy="62" r="45" fill="#a9643a"/><path d="M60 50c-7-10-36-10-36 16 0 20 16 30 36 30s36-10 36-30c0-26-29-26-36-16Z" fill="#fbf1e0"/><ellipse cx="35" cy="80" rx="6" ry="4" fill="#f0a58a"/><ellipse cx="85" cy="80" rx="6" ry="4" fill="#f0a58a"/><path d="M52 73c2-4 14-4 16 0 1 3-5 9-8 9s-9-6-8-9Z" fill="#eda32f"/><circle cx="42" cy="66" r="9" fill="#2a1a14"/><circle cx="44.7" cy="62.8" r="3" fill="#fff"/><circle cx="78" cy="66" r="9" fill="#2a1a14"/><circle cx="80.7" cy="62.8" r="3" fill="#fff"/><path d="M29 104q31 12 62 0" fill="none" stroke="#46962b" stroke-width="12" stroke-linecap="round"/>';

/** Koala mit grünem Halstuch: Groala. */
const koala =
  '<path d="M20 120c0-20 16-32 40-32s40 12 40 32Z" fill="#8f9aa3"/><circle cx="21" cy="34" r="20" fill="#8f9aa3"/><circle cx="99" cy="34" r="20" fill="#8f9aa3"/><circle cx="21" cy="36" r="11.5" fill="#f3c9c4"/><circle cx="99" cy="36" r="11.5" fill="#f3c9c4"/><path d="M46 22c-1-6 2-11 6-13 1 3 2 5 4 6 0-5 3-9 7-11 2 3 3 7 2 11 2-1 4-3 5-5 4 3 5 8 3 13Z" fill="#8f9aa3"/><circle cx="60" cy="62" r="45" fill="#8f9aa3"/><ellipse cx="60" cy="88" rx="25" ry="17" fill="#eceff1"/><ellipse cx="32" cy="83" rx="6" ry="4" fill="#eda9a0"/><ellipse cx="88" cy="83" rx="6" ry="4" fill="#eda9a0"/><path d="M60 56c8 0 11 8 11 16 0 9-5 14-11 14s-11-5-11-14c0-8 3-16 11-16Z" fill="#2b2f36"/><ellipse cx="56.5" cy="63" rx="2.6" ry="4" fill="#5b626c"/><path d="M52 92q8 6 16 0" fill="none" stroke="#2b2f36" stroke-width="2.6" stroke-linecap="round"/><circle cx="38" cy="66" r="8.5" fill="#1f2228"/><circle cx="40.6" cy="62.9" r="2.9" fill="#fff"/><circle cx="82" cy="66" r="8.5" fill="#1f2228"/><circle cx="84.6" cy="62.9" r="2.9" fill="#fff"/><path d="M29 104q31 12 62 0" fill="none" stroke="#46962b" stroke-width="12" stroke-linecap="round"/>';

export const FRIEND_SVG_INNER = { social: spatz, assistenz: koala } as const satisfies Record<
  FriendId,
  string
>;

/**
 * Dieselben Tiere als Linien-Icon (viewBox 0 0 24 24) für Navigationslisten, im
 * Raster der Lucide-Icons daneben: keine eigene Farbe, der Strich kommt vom
 * umgebenden `<svg>` (`fill="none" stroke="currentColor"`, runde Enden).
 */
export const FRIEND_LINE_ICON_INNER = {
  social:
    '<circle cx="12" cy="13.2" r="6.8"/><path d="M12 6.4c-.1-1.8-.8-3.1-2.3-4"/><path d="M12 6.4c.4-1.3 1.2-2.3 2.6-2.8"/><path d="M10.7 13.9h2.6L12 16Z" fill="currentColor"/><path d="M8.8 11.9h.01"/><path d="M15.2 11.9h.01"/><path d="M10 19.8v1.9"/><path d="M14 19.8v1.9"/>',
  assistenz:
    '<circle cx="12" cy="13.8" r="6.8"/><path d="M5.64 11.38A3.3 3.3 0 1 1 8.59 7.91"/><path d="M15.41 7.91A3.3 3.3 0 1 1 18.36 11.38"/><ellipse cx="12" cy="14.9" rx="1.25" ry="1.9" fill="currentColor"/><path d="M8.7 12.8h.01"/><path d="M15.3 12.8h.01"/>',
} as const satisfies Record<FriendId, string>;

/**
 * Die ganze Figur in Teilen, für die Lade-Animation: Sie hüpft, der Körper
 * federt, die Augen blinzeln. Reihenfolge = Zeichenreihenfolge.
 */
export const FRIEND_HOP_FIGURE = {
  social: {
    legs: '<path d="M46 106v10M40 117h12M74 106v10M68 117h12" stroke="#eda32f" stroke-width="4" stroke-linecap="round"/>',
    body: '<path d="M59 20C50 18 47 11 49 5c6 1 10 5 11 10 2-5 6-8 11-8 1 6-3 12-10 14Z" fill="#a9643a"/><circle cx="60" cy="64" r="47" fill="#a9643a"/><path d="M60 50c-7-10-38-10-38 17 0 26 17 44 38 44s38-18 38-44c0-27-31-27-38-17Z" fill="#fbf1e0"/><path d="M17 60c-9 12-9 28 4 40 9-10 8-28-4-40Z" fill="#84482a"/><path d="M103 60c9 12 9 28-4 40-9-10-8-28 4-40Z" fill="#84482a"/><ellipse cx="35" cy="79" rx="6" ry="4" fill="#f0a58a"/><ellipse cx="85" cy="79" rx="6" ry="4" fill="#f0a58a"/><path d="M52 72c2-4 14-4 16 0 1 3-5 9-8 9s-9-6-8-9Z" fill="#eda32f"/>',
    eyes: '<circle cx="42" cy="65" r="9" fill="#2a1a14"/><circle cx="44.7" cy="61.8" r="3" fill="#fff"/><circle cx="78" cy="65" r="9" fill="#2a1a14"/><circle cx="80.7" cy="61.8" r="3" fill="#fff"/>',
  },
  assistenz: {
    legs: '<path d="M45 108v7M75 108v7" stroke="#76828c" stroke-width="13" stroke-linecap="round"/>',
    body: '<circle cx="21" cy="36" r="20" fill="#8f9aa3"/><circle cx="99" cy="36" r="20" fill="#8f9aa3"/><circle cx="21" cy="38" r="11.5" fill="#f3c9c4"/><circle cx="99" cy="38" r="11.5" fill="#f3c9c4"/><path d="M46 23c-1-6 2-11 6-13 1 3 2 5 4 6 0-5 3-9 7-11 2 3 3 7 2 11 2-1 4-3 5-5 4 3 5 8 3 13Z" fill="#8f9aa3"/><circle cx="60" cy="64" r="47" fill="#8f9aa3"/><ellipse cx="60" cy="88" rx="25" ry="17" fill="#eceff1"/><ellipse cx="32" cy="83" rx="6" ry="4" fill="#eda9a0"/><ellipse cx="88" cy="83" rx="6" ry="4" fill="#eda9a0"/><path d="M60 56c8 0 11 8 11 16 0 9-5 14-11 14s-11-5-11-14c0-8 3-16 11-16Z" fill="#2b2f36"/><ellipse cx="56.5" cy="63" rx="2.6" ry="4" fill="#5b626c"/><path d="M52 92q8 6 16 0" fill="none" stroke="#2b2f36" stroke-width="2.6" stroke-linecap="round"/><path d="M17 74c-7 8-7 20 3 27 8-7 7-20-3-27Z" fill="#76828c"/><path d="M103 74c7 8 7 20-3 27-8-7-7-20 3-27Z" fill="#76828c"/>',
    eyes: '<circle cx="38" cy="66" r="8.5" fill="#1f2228"/><circle cx="40.6" cy="62.9" r="2.9" fill="#fff"/><circle cx="82" cy="66" r="8.5" fill="#1f2228"/><circle cx="84.6" cy="62.9" r="2.9" fill="#fff"/>',
  },
} as const satisfies Record<FriendId, { legs: string; body: string; eyes: string }>;

/** Quadratischer Ausschnitt mit Luft nach oben, damit der Sprung nicht anstößt. */
export const FRIEND_HOP_VIEWBOX = '-9 -17 138 138';

/** Das vollständige SVG für die App (`SvgXml`). */
export function friendSvgXml(id: FriendId): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">${FRIEND_SVG_INNER[id]}</svg>`;
}
