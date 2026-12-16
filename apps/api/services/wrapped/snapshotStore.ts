/**
 * Frozen Wrapped stories in `wrapped_snapshots`. Writing a story makes it a
 * draft again (`published_at` NULL); publishing never recomputes.
 */
import { and, eq, inArray, isNotNull } from 'drizzle-orm';

import { wrappedSnapshots } from '../../database/schema/index.js';
import { getDrizzleInstance } from '../../database/services/DrizzleService.js';

export const PLATFORM_REF = 'platform';

export interface StoredSnapshot {
  ref: string;
  payload: unknown;
  computedAt: Date;
  publishedAt: Date | null;
}

/** Published stories of an edition; drafts too with `includeDrafts`. */
export async function listSnapshots(
  edition: string,
  options: { includeDrafts: boolean }
): Promise<StoredSnapshot[]> {
  const rows = await getDrizzleInstance()
    .select()
    .from(wrappedSnapshots)
    .where(
      and(
        eq(wrappedSnapshots.edition, edition),
        options.includeDrafts ? undefined : isNotNull(wrappedSnapshots.published_at)
      )
    );
  return rows.map((row) => ({
    ref: row.ref,
    payload: row.payload,
    computedAt: row.computed_at,
    publishedAt: row.published_at,
  }));
}

export async function readSnapshot(
  edition: string,
  ref: string,
  options: { includeDrafts: boolean }
): Promise<unknown> {
  const [row] = await getDrizzleInstance()
    .select()
    .from(wrappedSnapshots)
    .where(
      and(
        eq(wrappedSnapshots.edition, edition),
        eq(wrappedSnapshots.ref, ref),
        options.includeDrafts ? undefined : isNotNull(wrappedSnapshots.published_at)
      )
    );
  return row?.payload ?? null;
}

export async function writeSnapshot(edition: string, ref: string, payload: unknown): Promise<void> {
  const now = new Date();
  await getDrizzleInstance()
    .insert(wrappedSnapshots)
    .values({ edition, ref, payload, computed_at: now, published_at: null })
    .onConflictDoUpdate({
      target: [wrappedSnapshots.edition, wrappedSnapshots.ref],
      set: { payload, computed_at: now, published_at: null },
    });
}

/** Publishes the given refs (all of the edition with `null`); returns those it published. */
export async function publishSnapshots(edition: string, refs: string[] | null): Promise<string[]> {
  const rows = await getDrizzleInstance()
    .update(wrappedSnapshots)
    .set({ published_at: new Date() })
    .where(
      and(
        eq(wrappedSnapshots.edition, edition),
        refs ? inArray(wrappedSnapshots.ref, refs) : undefined
      )
    )
    .returning({ ref: wrappedSnapshots.ref });
  return rows.map((row) => row.ref);
}
