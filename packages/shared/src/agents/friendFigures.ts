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

export const FRIEND_SVG_INNER = { social: spatz } as const satisfies Record<FriendId, string>;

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
} as const satisfies Record<FriendId, { legs: string; body: string; eyes: string }>;

/** Quadratischer Ausschnitt mit Luft nach oben, damit der Sprung nicht anstößt. */
export const FRIEND_HOP_VIEWBOX = '-9 -17 138 138';

/** Das vollständige SVG für die App (`SvgXml`). */
export function friendSvgXml(id: FriendId): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">${FRIEND_SVG_INNER[id]}</svg>`;
}
