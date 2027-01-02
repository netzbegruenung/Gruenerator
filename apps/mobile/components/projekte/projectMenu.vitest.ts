import { describe, expect, it } from 'vitest';

import { buildProjectActions } from './projectMenu';

const group = { id: 'g', name: 'Projekt', role: 'member', created_by: 'owner' };
const ids = (...args: Parameters<typeof buildProjectActions>) =>
  buildProjectActions(...args).map((a) => a.id);

describe('buildProjectActions', () => {
  it('offers members only to leave', () => {
    expect(ids(group, 'me')).toEqual(['leave']);
  });

  it('offers the owner everything but leaving', () => {
    expect(ids({ ...group, isAdmin: true, join_token: 't' }, 'owner')).toEqual([
      'invite',
      'share',
      'edit',
    ]);
  });

  it('invites nobody into an archived project', () => {
    const archived = { ...group, isAdmin: true, join_token: 't', archived_at: '2026-01-01' };
    expect(ids(archived, 'owner')).toEqual(['edit']);
  });

  it('offers nothing in the system project', () => {
    expect(ids({ ...group, is_system: true }, 'me')).toEqual([]);
  });
});
