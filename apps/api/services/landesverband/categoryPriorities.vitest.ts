import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => {
  const chain = {
    delete: vi.fn(() => chain),
    insert: vi.fn(() => chain),
    values: vi.fn(() => chain),
    onConflictDoUpdate: vi.fn(async () => undefined),
    where: vi.fn(async () => undefined),
  };
  return chain;
});
vi.mock('../../database/services/DrizzleService.js', () => ({ getDrizzleInstance: () => db }));
vi.mock('../notebook/collectionFacets.js', () => ({ facetValueCounts: vi.fn() }));

import {
  lvIdForSystemCollection,
  setCategoryPriority,
  systemCollectionIdForLv,
} from './categoryPriorities.js';

describe('LV ↔ system collection', () => {
  it('lvIdForSystemCollection maps berlin-system to berlin', () => {
    expect(lvIdForSystemCollection('berlin-system')).toBe('berlin');
    expect(systemCollectionIdForLv('berlin')).toBe('berlin-system');
  });

  it('parteitage-system is no LV notebook even though it reads the same points', () => {
    expect(lvIdForSystemCollection('parteitage-system')).toBeNull();
  });

  it('oesterreich has no category collection (own collection without content_type)', () => {
    expect(systemCollectionIdForLv('oesterreich')).toBeNull();
    expect(lvIdForSystemCollection('oesterreich-gruene-system')).toBeNull();
  });

  it('a user notebook id is no LV collection', () => {
    expect(lvIdForSystemCollection('11111111-2222-3333-4444-555555555555')).toBeNull();
  });
});

describe('setCategoryPriority', () => {
  beforeEach(() => vi.clearAllMocks());

  it('normal deletes the row', async () => {
    await setCategoryPriority('berlin', 'presse', 'normal', 'user-1');
    expect(db.delete).toHaveBeenCalled();
    expect(db.insert).not.toHaveBeenCalled();
  });

  it('high upserts the row', async () => {
    await setCategoryPriority('berlin', 'beschluss', 'high', 'user-1');
    expect(db.insert).toHaveBeenCalled();
    expect(db.values).toHaveBeenCalledWith(
      expect.objectContaining({
        landesverband_id: 'berlin',
        content_type: 'beschluss',
        priority: 'high',
        updated_by: 'user-1',
      })
    );
  });
});
