import type { PdfFieldDef, PdfFieldState, PdfPageRef } from '@gruenerator/contracts';

export type FieldStatus = 'check' | 'fill' | 'done';

export function fieldStatus(
  def: PdfFieldDef,
  state: PdfFieldState | null,
  pendingIds: ReadonlySet<string>
): FieldStatus {
  if (def.origin === 'anchor' && !state?.confirmed) return 'check';
  if (!state || state.value === '' || pendingIds.has(def.id)) return 'fill';
  return 'done';
}

/** Page order, then reading order (top to bottom, left to right). */
export function orderFields(
  defs: readonly PdfFieldDef[],
  pages: readonly Pick<PdfPageRef, 'id'>[]
): PdfFieldDef[] {
  const pageIndex = new Map(pages.map((p, i) => [p.id, i]));
  return [...defs].sort(
    (a, b) =>
      (pageIndex.get(a.pageId) ?? 0) - (pageIndex.get(b.pageId) ?? 0) ||
      a.box.y - b.box.y ||
      a.box.x - b.box.x
  );
}

/**
 * The next field to work on: first a position to check, then an empty field,
 * walking `defs` (already in page/reading order) from `currentId` onwards.
 */
export function nextField(
  defs: readonly PdfFieldDef[],
  states: Readonly<Record<string, PdfFieldState>>,
  pendingIds: ReadonlySet<string>,
  currentId: string | null
): string | null {
  const start = currentId ? defs.findIndex((d) => d.id === currentId) : -1;
  const rotated = [...defs.slice(start + 1), ...defs.slice(0, Math.max(start, 0))];
  for (const wanted of ['check', 'fill'] as const) {
    const hit = rotated.find(
      (d) => d.id !== currentId && fieldStatus(d, states[d.id] ?? null, pendingIds) === wanted
    );
    if (hit) return hit.id;
  }
  return null;
}

export const todayString = (now = new Date()): string => {
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  return `${dd}.${mm}.${now.getFullYear()}`;
};
