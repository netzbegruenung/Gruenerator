import { describe, expect, it, vi } from 'vitest';

vi.mock('../../database/services/PostgresService.js', () => ({ getPostgresInstance: vi.fn() }));

import { hasLandLevelRoleIn } from './landLevelMembers.js';

describe('hasLandLevelRoleIn', () => {
  it('zählt Rollen auf Landesebene im eigenen Land', () => {
    const roles = [
      { ebene: 'land', rolle: 'Mitarbeiter*in Landtagsfraktion', bundesland: 'Hessen' },
    ];
    expect(hasLandLevelRoleIn(roles, 'hessen')).toBe(true);
  });

  it('zählt Kreis- und Ortsverbandsrollen im selben Land nicht', () => {
    const roles = [
      { ebene: 'kreisverband', rolle: 'Mitarbeiter*in Kreisverband', bundesland: 'Hessen' },
      { ebene: 'ortsverband', rolle: 'Ratsmitglied', bundesland: 'Hessen' },
    ];
    expect(hasLandLevelRoleIn(roles, 'hessen')).toBe(false);
  });

  it('findet die Landesrolle auch hinter einer Kreisrolle und nur im passenden Land', () => {
    const roles = [
      { ebene: 'kreisverband', rolle: 'Mitarbeiter*in Kreisverband', bundesland: 'Hessen' },
      {
        ebene: 'land',
        rolle: 'Mitarbeiter*in Landesgeschäftsstelle',
        bundesland: 'Baden-Württemberg',
      },
    ];
    expect(hasLandLevelRoleIn(roles, 'baden-wuerttemberg')).toBe(true);
    expect(hasLandLevelRoleIn(roles, 'hessen')).toBe(false);
  });

  it('übersteht fehlende oder kaputte Rollen', () => {
    expect(hasLandLevelRoleIn(null, 'hessen')).toBe(false);
    expect(hasLandLevelRoleIn([null, { ebene: 'land' }], 'hessen')).toBe(false);
  });
});
