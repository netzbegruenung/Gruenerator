/**
 * canWriteDocument must answer exactly as the Hocuspocus connection does
 * (`readOnly` in services/hocuspocus/src/auth.ts): the REST layer refused
 * project editors a canvas they could edit live, and let an explicit viewer
 * write through an editor link (#4887). The same cases are pinned on the
 * Hocuspocus side in services/hocuspocus/src/auth.vitest.ts.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const { query } = vi.hoisted(() => ({ query: vi.fn() }));

vi.mock('../../database/services/PostgresService/PostgresService.js', () => ({
  getPostgresInstance: () => ({ query }),
}));

const { siteRole } = vi.hoisted(() => ({ siteRole: vi.fn() }));
vi.mock('../sites/documentSiteRole.js', () => ({ siteRoleForDocument: siteRole }));

const { canWriteDocument, checkDocumentWriteAccess } = await import('./documentAccess.js');

type Group = { read?: boolean; write?: boolean } | null;

/** Wie Postgres die Aggregat-Abfrage über alle Projekte der Person beantwortet. */
function aggregate(shares: NonNullable<Group>[]) {
  const readable = shares.filter((g) => g.read !== false);
  if (readable.length === 0) return [{ doc_write: null, via_document: null }];
  return [{ doc_write: readable.some((g) => g.write === true), via_document: true }];
}

function primeDb(group: Group | NonNullable<Group>[], doc: Record<string, unknown> | null = null) {
  const shares = Array.isArray(group) ? group : group ? [group] : [];
  query.mockReset().mockImplementation(async (sql: string) => {
    if (/FROM group_content_shares/i.test(sql)) return aggregate(shares);
    if (/FROM collaborative_documents/i.test(sql)) return doc ? [doc] : [];
    return [];
  });
}

const doc = (overrides: Record<string, unknown> = {}) => ({
  id: 'doc-1',
  created_by: 'owner-1',
  permissions: {},
  is_public: false,
  share_mode: 'private',
  share_permission: null,
  ...overrides,
});

const viewerEntry = { 'user-9': { level: 'viewer' } };

const cases: [string, Record<string, unknown>, Group, boolean][] = [
  ['the owner', { created_by: 'user-9' }, null, true],
  ['a direct editor', { permissions: { 'user-9': { level: 'editor' } } }, null, true],
  [
    'an explicit viewer on an editor link',
    { permissions: viewerEntry, share_mode: 'authenticated', share_permission: 'editor' },
    null,
    false,
  ],
  [
    'an explicit viewer on a public editor link',
    { permissions: viewerEntry, is_public: true, share_mode: 'public', share_permission: 'editor' },
    null,
    false,
  ],
  ['an editor link', { share_mode: 'authenticated', share_permission: 'editor' }, null, true],
  ['a public link without share_permission', { is_public: true, share_mode: 'public' }, null, true],
  [
    'a viewer link, even with a project write share',
    { share_mode: 'authenticated', share_permission: 'viewer' },
    { read: true, write: true },
    false,
  ],
  ['a project write share', {}, { read: true, write: true }, true],
  ['a project read share', {}, { read: true, write: false }, false],
  ['a project share with read off', {}, { read: false, write: true }, false],
  [
    'an entry without a level, even with a project write share',
    { permissions: { 'user-9': {} } },
    { read: true, write: true },
    false,
  ],
  ['nobody in particular', {}, null, false],
];

describe('canWriteDocument', () => {
  beforeEach(() => {
    primeDb(null);
    siteRole.mockReset().mockResolvedValue(null);
  });

  it.each([
    ['admin', true],
    ['editor', true],
    ['viewer', false],
  ])('Website role %s on an article doc, over a viewer entry → %s', async (role, expected) => {
    siteRole.mockResolvedValue(role);
    expect(await canWriteDocument(doc({ permissions: viewerEntry }), 'user-9')).toBe(expected);
  });

  it('never asks the Website for an anonymous reader', async () => {
    siteRole.mockResolvedValue('admin');
    expect(await canWriteDocument(doc(), null)).toBe(false);
    expect(siteRole).not.toHaveBeenCalled();
  });

  it.each(cases)('%s', async (_name, overrides, group, expected) => {
    primeDb(group);
    expect(await canWriteDocument(doc(overrides), 'user-9')).toBe(expected);
  });

  it('takes the strongest right across all projects, whichever row comes first', async () => {
    primeDb([
      { read: true, write: false },
      { read: true, write: true },
    ]);
    expect(await canWriteDocument(doc(), 'user-9')).toBe(true);
    primeDb([
      { read: true, write: true },
      { read: true, write: false },
    ]);
    expect(await canWriteDocument(doc(), 'user-9')).toBe(true);
  });

  it('aggregates in SQL instead of picking one row', async () => {
    primeDb({ read: true, write: false });
    await canWriteDocument(doc(), 'user-9');
    const groupSql = query.mock.calls
      .map(([sql]) => sql as string)
      .find((sql) => /FROM group_content_shares/i.test(sql));
    expect(groupSql).toMatch(/bool_or/);
    expect(groupSql).not.toMatch(/LIMIT 1/);
  });

  it('counts a canvas_template project share like Hocuspocus does', async () => {
    primeDb({ read: true, write: true });
    await canWriteDocument(doc(), 'user-9');
    const groupSql = query.mock.calls
      .map(([sql]) => sql as string)
      .find((sql) => /FROM group_content_shares/i.test(sql));
    expect(groupSql).toContain("'canvas_template'");
  });
});

// Anonymous readers get the connection's guest rule (authenticateAsGuest):
// a public document, writable unless the link is a viewer link (#4893).
const anonymousCases: [string, Record<string, unknown>, boolean][] = [
  ['a public document without share_permission', { is_public: true, share_mode: 'public' }, true],
  [
    'a public editor link',
    { is_public: true, share_mode: 'public', share_permission: 'editor' },
    true,
  ],
  [
    'a public viewer link',
    { is_public: true, share_mode: 'public', share_permission: 'viewer' },
    false,
  ],
  ['a private document', {}, false],
  [
    'an authenticated-only editor link',
    { share_mode: 'authenticated', share_permission: 'editor' },
    false,
  ],
  ['a document whose owner column is empty', { created_by: null }, false],
];

describe('canWriteDocument — anonymous reader', () => {
  it.each(anonymousCases)('%s', async (_name, overrides, expected) => {
    primeDb({ read: true, write: true });
    expect(await canWriteDocument(doc(overrides), null)).toBe(expected);
    expect(query).not.toHaveBeenCalled();
  });
});

describe('checkDocumentWriteAccess', () => {
  it('applies the same rule to the stored row', async () => {
    primeDb({ read: true, write: true }, doc());
    expect(await checkDocumentWriteAccess('doc-1', 'user-9')).toBe(true);
  });

  it('refuses a document that does not exist', async () => {
    primeDb(null, null);
    expect(await checkDocumentWriteAccess('doc-1', 'user-9')).toBe(false);
  });
});
