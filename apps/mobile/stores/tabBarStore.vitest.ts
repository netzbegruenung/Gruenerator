import { describe, expect, it, vi } from 'vitest';

vi.mock('@react-native-async-storage/async-storage', () => ({ default: {} }));

import { migrateTabSlots, pinTabSlot, unpinTabSlot } from './tabBarStore';

describe('pinTabSlot', () => {
  it('fills a free place at the end', () => {
    expect(pinTabSlot(['projekte'], 'marktplatz')).toEqual(['projekte', 'marktplatz']);
  });

  it('with both places taken, replaces the one named, in its place', () => {
    expect(pinTabSlot(['projekte', 'studio'], 'marktplatz', 'projekte')).toEqual([
      'marktplatz',
      'studio',
    ]);
  });

  it('with both places taken and nothing named, changes nothing', () => {
    expect(pinTabSlot(['projekte', 'studio'], 'marktplatz')).toEqual(['projekte', 'studio']);
  });

  it('does not pin twice', () => {
    expect(pinTabSlot(['projekte', 'studio'], 'studio', 'projekte')).toEqual([
      'projekte',
      'studio',
    ]);
  });
});

describe('unpinTabSlot', () => {
  it('leaves the place empty', () => {
    expect(unpinTabSlot(['projekte', 'studio'], 'projekte')).toEqual(['studio']);
  });
});

describe('migrateTabSlots', () => {
  it('starts with Projekte and the Workplace', () => {
    expect(migrateTabSlots(null)).toEqual({ slots: ['projekte', 'studio'] });
  });

  it('drops unknown and doubled ids and keeps two at most', () => {
    expect(
      migrateTabSlots({ slots: ['wissen', 'sites', 'sites', 'marktplatz', 'projekte'] })
    ).toEqual({ slots: ['sites', 'marktplatz'] });
  });

  it('keeps an emptied bar empty', () => {
    expect(migrateTabSlots({ slots: [] })).toEqual({ slots: [] });
  });
});
