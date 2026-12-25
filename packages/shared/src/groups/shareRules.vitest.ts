import { describe, expect, it } from 'vitest';

import { canPostInGroup, canShareIntoGroup, canStartProjectChat } from './types.js';

describe('canShareIntoGroup', () => {
  it('lets only admins share when the project says „nur Admins“', () => {
    expect(canShareIntoGroup({ isAdmin: false, share_policy: 'admins' })).toBe(false);
    expect(canShareIntoGroup({ isAdmin: true, share_policy: 'admins' })).toBe(true);
  });

  it('treats a missing policy as „alle Mitglieder“ (list endpoints, older servers)', () => {
    expect(canShareIntoGroup({ isAdmin: false, share_policy: null })).toBe(true);
    expect(canShareIntoGroup({ isAdmin: false })).toBe(true);
  });

  it('still blocks archived projects and non-admins in the system project', () => {
    expect(
      canShareIntoGroup({
        isAdmin: true,
        archived_at: '2026-12-01T00:00:00Z',
        share_policy: 'members',
      })
    ).toBe(false);
    expect(canShareIntoGroup({ is_system: true, isAdmin: false })).toBe(false);
  });
});

describe('canPostInGroup', () => {
  it('needs the Austausch switched on', () => {
    expect(canPostInGroup({ isAdmin: true, austausch_enabled: false })).toBe(false);
    expect(canPostInGroup({ isAdmin: false })).toBe(true);
  });

  it('follows the share policy', () => {
    expect(canPostInGroup({ isAdmin: false, share_policy: 'admins' })).toBe(false);
  });
});

describe('canStartProjectChat', () => {
  it('needs only membership: not the system project, not archived', () => {
    expect(canStartProjectChat({ is_system: false, archived_at: null })).toBe(true);
    expect(canStartProjectChat({ is_system: true })).toBe(false);
    expect(canStartProjectChat({ archived_at: '2026-12-01T00:00:00Z' })).toBe(false);
  });
});
