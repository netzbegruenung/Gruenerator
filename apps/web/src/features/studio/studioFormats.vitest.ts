import { describe, expect, it } from 'vitest';

import { visibleStudioFormats } from './studioFormats';

describe('visibleStudioFormats', () => {
  it('shows the admin-only KI-Schnitt to instance admins alone', () => {
    const ids = (admin: boolean) => visibleStudioFormats(admin).map((f) => f.id);
    expect(ids(false)).not.toContain('ki-schnitt');
    expect(ids(true)).toContain('ki-schnitt');
  });
});
