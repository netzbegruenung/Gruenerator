import type { Row, RowGroup } from '../types';

/**
 * Rows in the order the drag reorder expects (`onDragReorder`), with the card
 * swapped with its neighbour inside its column. Returns null at the column's
 * edge or when the card is not displayed.
 *
 * Single-pointer alternative to dragging a card within its column (WCAG 2.5.7).
 */
export function moveWithinColumn(
  groups: RowGroup[],
  rowId: string,
  direction: 'up' | 'down'
): Row[] | null {
  const group = groups.find((g) => g.rows.some((r) => r.id === rowId));
  if (!group) return null;
  const index = group.rows.findIndex((r) => r.id === rowId);
  const target = index + (direction === 'up' ? -1 : 1);
  if (target < 0 || target >= group.rows.length) return null;
  const swapped = group.rows.slice();
  [swapped[index], swapped[target]] = [swapped[target]!, swapped[index]!];
  // Die Zellen bleiben unberührt: innerhalb einer Spalte ändert sich der
  // Gruppenwert nicht, und `groupId` ist nicht immer dieser Wert (`_checked`,
  // `_unchecked`, `_ungrouped`, `_all`). `onDragReorder` ordnet dann nur um.
  return groups.flatMap((g) => (g === group ? swapped : g.rows));
}
