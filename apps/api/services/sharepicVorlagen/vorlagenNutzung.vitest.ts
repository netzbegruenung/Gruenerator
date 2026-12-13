/**
 * Der Vorlagen-Zähler speichert nur (Tag, Art, Id): unbekannte Ids zählen nicht,
 * eine nicht öffentliche Nutzer-Vorlage zählt ohne Id als `privat`, und ein
 * Fehler beim Zählen wirft nie.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  query: vi.fn(),
  queryOne: vi.fn(),
  getSharepicVorlage: vi.fn(),
}));

vi.mock('../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => ({ query: m.query, queryOne: m.queryOne }),
}));
vi.mock('../../utils/logger.js', () => ({
  createLogger: () => ({ warn: vi.fn(), info: vi.fn(), error: vi.fn(), debug: vi.fn() }),
}));
vi.mock('./catalog.js', () => ({
  getSharepicVorlage: m.getSharepicVorlage,
  getSharepicSeite: () => null,
  getCanvasVorlage: () => null,
  getPrintVorlage: () => null,
  getSharepicBlock: () => null,
  listFolienVorlagen: (locale: string) =>
    locale === 'de-DE' ? [{ id: 'cd-folien', stil: 'cd', titel: 'Corporate Design' }] : [],
}));

const { recordVorlageNutzung, getVorlagenNutzung } = await import('./vorlagenNutzung.js');

const TEMPLATE_ID = '0b9c2f6e-2c1d-4f2a-9a43-5d6c7e8f9a01';

/** The (art, vorlage_id) of each INSERT. */
const inserted = () =>
  m.query.mock.calls
    .filter(([sql]) => String(sql).includes('INSERT INTO vorlage_usage_daily'))
    .map(([, params]) => params as unknown[]);

beforeEach(() => {
  m.query.mockReset().mockResolvedValue([]);
  m.queryOne.mockReset().mockResolvedValue(null);
  m.getSharepicVorlage.mockReset().mockReturnValue(null);
});

describe('recordVorlageNutzung', () => {
  it('counts a catalogue Vorlage under its id', async () => {
    m.getSharepicVorlage.mockReturnValue({ id: 'klima', titel: 'Klima', locale: 'de-DE' });
    await expect(recordVorlageNutzung('sharepic', 'klima')).resolves.toBe(true);
    expect(inserted()).toEqual([['sharepic', 'klima']]);
  });

  it('does not count an id the catalogue does not know', async () => {
    await expect(recordVorlageNutzung('sharepic', 'erfunden')).resolves.toBe(false);
    expect(inserted()).toEqual([]);
  });

  it('counts a deck style only if it is one', async () => {
    await expect(recordVorlageNutzung('folie', 'cd')).resolves.toBe(true);
    await expect(recordVorlageNutzung('folie', 'kein-stil')).resolves.toBe(false);
    expect(inserted()).toEqual([['folie', 'cd']]);
  });

  it('counts a public user Vorlage under its id', async () => {
    m.queryOne.mockResolvedValue({ id: TEMPLATE_ID });
    await recordVorlageNutzung('nutzer', TEMPLATE_ID);
    expect(inserted()).toEqual([['nutzer', TEMPLATE_ID]]);
  });

  it('counts a user Vorlage that is not public as privat, without its id', async () => {
    await recordVorlageNutzung('nutzer', TEMPLATE_ID);
    expect(inserted()).toEqual([['privat', '']]);
  });

  it('asks the database nothing for an id that is no uuid', async () => {
    await recordVorlageNutzung('nutzer', "x'; DROP TABLE profiles; --");
    expect(m.queryOne).not.toHaveBeenCalled();
    expect(inserted()).toEqual([['privat', '']]);
  });

  it('drops the id of a privat use', async () => {
    await recordVorlageNutzung('privat', 'whatever');
    expect(inserted()).toEqual([['privat', '']]);
  });

  it('never throws when the count fails', async () => {
    m.getSharepicVorlage.mockReturnValue({ id: 'klima', titel: 'Klima', locale: 'de-DE' });
    m.query.mockRejectedValue(new Error('db down'));
    await expect(recordVorlageNutzung('sharepic', 'klima')).resolves.toBe(false);
  });
});

describe('getVorlagenNutzung', () => {
  it('names catalogue entries, deck styles and only public user Vorlagen', async () => {
    m.getSharepicVorlage.mockImplementation((id: string) =>
      id === 'klima' ? { id, titel: 'Klima', locale: 'de-AT' } : null
    );
    m.query.mockImplementation((sql: string) =>
      Promise.resolve(
        sql.includes('FROM vorlage_usage_daily')
          ? [
              { art: 'sharepic', vorlage_id: 'klima', count: 7 },
              { art: 'sharepic', vorlage_id: 'weg', count: 3 },
              { art: 'folie', vorlage_id: 'cd', count: 2 },
              { art: 'nutzer', vorlage_id: TEMPLATE_ID, count: 2 },
              { art: 'privat', vorlage_id: '', count: 1 },
            ]
          : // The title lookup finds nothing: the template is no longer public.
            []
      )
    );
    const items = await getVorlagenNutzung('2026-12-01', '2026-12-31');
    expect(items).toEqual([
      { art: 'sharepic', id: 'klima', count: 7, titel: 'Klima', locale: 'de-AT' },
      { art: 'sharepic', id: 'weg', count: 3, titel: null, locale: null },
      { art: 'folie', id: 'cd', count: 2, titel: 'Corporate Design', locale: null },
      { art: 'nutzer', id: TEMPLATE_ID, count: 2, titel: null, locale: null },
      { art: 'privat', id: '', count: 1, titel: null, locale: null },
    ]);
    const titleLookup = m.query.mock.calls.find(([sql]) => String(sql).includes('user_templates'));
    expect(String(titleLookup?.[0])).toContain('is_private = false');
  });
});
