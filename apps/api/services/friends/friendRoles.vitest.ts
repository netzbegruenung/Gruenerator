import { describe, expect, it } from 'vitest';

import {
  effectiveLandesverband,
  landesverbandFromRoles,
  postsForFromRoles,
} from './friendRoles.js';

const ratsmitglied = {
  ebene: 'ortsverband',
  rolle: 'Ratsmitglied',
  gliederung: 'Hennef',
  bundesland: 'Nordrhein-Westfalen',
};

describe('friend suggestions from roles', () => {
  it('turns local roles into what the person posts for', () => {
    expect(
      postsForFromRoles([
        ratsmitglied,
        { ebene: 'ortsverband', rolle: 'Presse & Social-Media', gliederung: 'Alfter' },
        {
          ebene: 'kreisverband',
          rolle: 'Mitarbeiter*in Kreistagsfraktion',
          gliederung: 'Rhein-Sieg',
        },
        { ebene: 'land', rolle: 'Mitarbeiter*in Landtagsfraktion', bundesland: 'Hessen' },
        { ebene: 'bund', rolle: 'Mitarbeiter*in MdB-Büro', abgeordnete: 'Kim Muster' },
        { ebene: 'ortsverband', rolle: 'Ratsmitglied', gliederung: 'Hennef' },
        { ebene: 'ortsverband', rolle: 'Ratsmitglied' },
      ])
    ).toEqual([
      'Ratsfraktion Hennef',
      'Ortsverband Alfter',
      'Kreistagsfraktion Rhein-Sieg',
      'Landtagsfraktion Hessen',
      'Büro Kim Muster',
    ]);
  });

  it('takes the Landesverband from the first role with a German state, notebook or not', () => {
    expect(landesverbandFromRoles([{ ebene: 'bund', rolle: 'x' }, ratsmitglied])).toBe('NRW');
    expect(
      landesverbandFromRoles([{ ebene: 'land', rolle: 'x', bundesland: 'Niedersachsen' }])
    ).toBe('NI');
    expect(landesverbandFromRoles([{ ebene: 'land', rolle: 'x', bundesland: 'Wien' }])).toBeNull();
  });

  it('lets a choice win over the roles, `none` switch it off, and reads the Fraktion too', () => {
    expect(effectiveLandesverband(null, [ratsmitglied])).toEqual({
      name: 'Nordrhein-Westfalen',
      codes: ['NRW', 'NRW-F'],
    });
    expect(effectiveLandesverband('HE', [ratsmitglied])?.codes).toEqual(['HE', 'HE-F']);
    expect(effectiveLandesverband('none', [ratsmitglied])).toBeNull();
  });
});
