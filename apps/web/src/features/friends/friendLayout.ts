import { type FriendId } from '@gruenerator/contracts';

interface LayoutState {
  /** Die eigene Karte des Friends ist da: Groalas Übersicht, bei Soli die LV-Posts. */
  main: boolean;
  /** Die große Karte hat genug zu sagen für zwei Drittel der Breite. */
  big: boolean;
  /** Sie ist mit drei Posts hoch genug für zwei Karten daneben, sonst steht dort eine. */
  tall: boolean;
  /** Die Einstellungen sind offen: Die Nachrichten-Karte bekommt die erste Zeile. */
  adjusting: boolean;
  /** In Österreich fehlen Groala die Landesverbände. */
  cardCount: number;
  /** Ohne Friend gibt es keine Nachrichten-Karte. */
  messages: boolean;
}

const CARDS: Record<FriendId, readonly string[]> = {
  assistenz: ['themen', 'wichtig', 'gruene', 'landesverbaende'],
  social: ['keywords', 'trends'],
};

const times = (n: number, name: string): string[] => Array<string>(n).fill(name);

/** Je drei Karten in eine Zeile, vier als zwei mal zwei, damit keine allein steht. */
function pack(names: readonly string[]): string[][] {
  if (names.length === 0) return [];
  const count = names.length === 4 ? 2 : Math.min(3, names.length);
  const row = names.slice(0, count).flatMap((name) => times(6 / count, name));
  return [row, ...pack(names.slice(count))];
}

/** `grid-template-areas` des Bereichs auf sechs Spalten. Die Nachrichten stehen rechts oben. */
export function friendAreas(
  friendId: FriendId,
  { main, big, tall, adjusting, cardCount, messages }: LayoutState
): string {
  const cards = CARDS[friendId].slice(0, cardCount);
  const top = adjusting ? [times(6, 'messages')] : [];
  let rows: string[][];
  if (main && big) {
    const beside = cards.slice(0, tall ? 2 : 1);
    rows = [
      ...[...(adjusting ? [] : ['messages']), ...beside].map((name) => [
        ...times(4, 'main'),
        ...times(2, name),
      ]),
      ...pack(cards.slice(beside.length)),
    ];
  } else {
    rows = pack(withMessages([...(main ? ['main'] : []), ...cards], messages && !adjusting));
  }
  return [...top, ...rows].map((row) => `"${row.join(' ')}"`).join(' ');
}

/** Rechts ans Ende der ersten Zeile. */
function withMessages(names: string[], messages: boolean): string[] {
  if (!messages) return names;
  const at = names.length === 3 ? 1 : 2;
  return [...names.slice(0, at), 'messages', ...names.slice(at)];
}

/**
 * Neben der großen Karte teilen sich die Karten den Platz, der übrig bleibt. Ist
 * dort eine offen, behält die andere ihre Höhe.
 */
export function friendRows(
  friendId: FriendId,
  { main, big, tall, adjusting }: LayoutState,
  openBeside: boolean
): string | null {
  if (!main || !big) return null;
  if (friendId === 'assistenz') return adjusting ? null : 'auto 1fr';
  if (!tall) return 'auto 1fr auto';
  return openBeside ? 'auto auto 1fr' : 'auto 1fr 1fr';
}
