/** One entry of the merged „Zuletzt" list: a chat the runtime holds, or a row of the server. */
export type MergedRecent<T, R> = { source: 'chat'; item: T } | { source: 'row'; item: R };

export interface RecentsSource<T> {
  /** Newest first. */
  items: readonly T[];
  dateOf: (item: T) => number;
  /** The source has further, older items it has not loaded. */
  hasMore: boolean;
}

export interface MergedRecents<T, R> {
  items: MergedRecent<T, R>[];
  /** The source to page next, or null when everything is shown. */
  loadNext: 'chat' | 'row' | null;
}

/**
 * Chats and all other formats in one list by date. Both sources come in pages,
 * so the list ends where the first one runs out while it still has more:
 * beyond that point a row would later jump down to make room for a newer one.
 */
export function mergeRecents<T, R>(
  chats: RecentsSource<T>,
  rows: RecentsSource<R>
): MergedRecents<T, R> {
  const items: MergedRecent<T, R>[] = [];
  let c = 0;
  let r = 0;
  for (;;) {
    const chatsLeft = c < chats.items.length;
    const rowsLeft = r < rows.items.length;
    if (!chatsLeft && chats.hasMore) return { items, loadNext: 'chat' };
    if (!rowsLeft && rows.hasMore) return { items, loadNext: 'row' };
    if (!chatsLeft && !rowsLeft) return { items, loadNext: null };
    if (chatsLeft && (!rowsLeft || chats.dateOf(chats.items[c]!) >= rows.dateOf(rows.items[r]!))) {
      items.push({ source: 'chat', item: chats.items[c++]! });
    } else {
      items.push({ source: 'row', item: rows.items[r++]! });
    }
  }
}
