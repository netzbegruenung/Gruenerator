import { type FriendId } from '@gruenerator/contracts';

interface LayoutState {
  /** Der Friend schreibt von sich aus: Seine große Karte ist da. */
  on: boolean;
  /** Die große Karte hat genug zu sagen für zwei Drittel der Breite. */
  big: boolean;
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
  { on, big, adjusting, cardCount, messages }: LayoutState
): string {
  const cards = CARDS[friendId].slice(0, cardCount);
  const top = adjusting ? [times(6, 'messages')] : [];
  let rows: string[][];
  if (on && big) {
    const beside = friendId === 'social' ? cards : cards.slice(0, 1);
    rows = [
      ...[...(adjusting ? [] : ['messages']), ...beside].map((name) => [
        ...times(4, 'main'),
        ...times(2, name),
      ]),
      ...pack(cards.slice(beside.length)),
    ];
  } else {
    rows = pack(withMessages([...(on ? ['main'] : []), ...cards], messages && !adjusting));
  }
  return [...top, ...rows].map((row) => `"${row.join(' ')}"`).join(' ');
}

/** Rechts ans Ende der ersten Zeile. */
function withMessages(names: string[], messages: boolean): string[] {
  if (!messages) return names;
  const at = names.length === 3 ? 1 : 2;
  return [...names.slice(0, at), 'messages', ...names.slice(at)];
}

/** Neben der großen Karte nimmt die letzte Karte den Platz, der übrig bleibt. */
export function friendRows(friendId: FriendId, { on, big, adjusting }: LayoutState): string | null {
  if (!on || !big) return null;
  if (friendId === 'social') return 'auto auto 1fr';
  return adjusting ? null : 'auto 1fr';
}
