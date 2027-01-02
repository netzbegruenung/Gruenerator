import { type UserRole } from '@gruenerator/chat/stores';
import { LV_HUBS, getLandesverbandHubById } from '@gruenerator/shared/agents';
import { type NotebookId } from '@gruenerator/shared/notebooks';
import { describe, expect, it } from 'vitest';

import { landesverbandHubGroups } from '../../../features/chat/landesverbandHubCards';

import {
  allRoleShortcuts,
  buildRoleShortcuts,
  bundesgeschaeftsstelleShortcut,
  grueneJugendShortcut,
  landesverbandShortcut,
  mdbBueroShortcut,
  roleHasSidebarShortcut,
} from './roleShortcuts';

const berlin = getLandesverbandHubById('berlin');
if (!berlin) throw new Error('Berlin-Hub fehlt in der Registry');

const lgsBerlin = {
  ebene: 'land',
  rolle: 'Mitarbeiter*in Landesgeschäftsstelle',
  bundesland: 'Berlin',
};
const gjVorOrt = {
  ebene: 'gruene-jugend',
  rolle: 'GRÜNE JUGEND vor Ort',
  bundesland: 'Bayern',
  gliederung: 'München',
};
const gjAt = { ebene: 'gruene-jugend', rolle: 'Bundesorganisation Grüne Jugend' };
const roles: UserRole[] = [{ ebene: 'kreisverband', rolle: 'Vorstand' }, lgsBerlin, gjVorOrt];

describe('landesverbandShortcut', () => {
  const shortcut = landesverbandShortcut(berlin, roles, 'de-DE', 'production');

  it('carries the LGS role, not the first role of the list', () => {
    expect(shortcut.role).toEqual(lgsBerlin);
  });

  it('opens every LV recipe in the LV notebook and links notebook and Marktplatz', () => {
    const recipes = landesverbandHubGroups(berlin, 'production').flatMap((g) => g.recipes);
    // Jede LV-Familie hat ihr Rezept: PR (Partei, Fraktion, Insta), Bürger*innen,
    // Wahlprüfsteine, Beschluss, Wahlprogramm — kein Agent-Eintrag mehr.
    expect(recipes.map((r) => r.mention)).toEqual(
      expect.arrayContaining(['presse-berlin-partei', 'wahlpruefstein-berlin', 'buerger-berlin'])
    );
    // The recipe shapes an answer from the LV's own sources, not a chat turn.
    expect(shortcut.recipes).toEqual(
      recipes.map(({ mention, title }) => ({
        key: mention,
        label: title,
        path: `/notebooks/berlin?rezept=${mention}`,
      }))
    );
    expect(shortcut.links.map((l) => [l.key, l.kind, l.path])).toEqual([
      ['notebook', 'notebook', '/notebooks/berlin'],
      ['rezepte', 'marketplace', `/marktplatz/landesverband/${berlin.slug}`],
    ]);
  });

  it('opens every LV recipe in its own LV notebook, or in the chat where there is none', () => {
    const withoutNotebook: string[] = [];
    for (const hub of LV_HUBS) {
      const { recipes, links } = landesverbandShortcut(hub, [], hub.audience, 'production');
      const notebook = links.find((l) => l.key === 'notebook');
      if (!notebook) withoutNotebook.push(hub.slug);
      for (const link of recipes) {
        expect(link.path, `${hub.slug}: ${link.key}`).toBe(
          notebook ? `${notebook.path}?rezept=${link.key}` : `/chat?rezept=${link.key}`
        );
      }
    }
    // Hamburg and Schleswig-Holstein have no notebook page, and today no
    // recipe either — so in practice every LV recipe opens its notebook.
    expect(withoutNotebook).toEqual(['gruene-hamburg', 'gruene-schleswig-holstein']);
  });

  it('keeps the chat link for a hub without a notebook page', () => {
    const { recipes, links } = landesverbandShortcut(
      { ...berlin, notebookId: 'kein-notebook' as NotebookId },
      [],
      'de-DE',
      'production'
    );
    expect(links.some((l) => l.key === 'notebook')).toBe(false);
    for (const link of recipes) {
      expect(link.path).toBe(`/chat?rezept=${link.key}`);
    }
  });
});

describe('grueneJugendShortcut', () => {
  it('offers nothing without a GJ role', () => {
    expect(grueneJugendShortcut([lgsBerlin], 'de-DE')).toBeNull();
  });

  it('prefers the GJ role of the own country', () => {
    expect(grueneJugendShortcut([gjAt, gjVorOrt], 'de-DE')?.role).toEqual(gjVorOrt);
    const at = grueneJugendShortcut([gjVorOrt, gjAt], 'de-AT');
    expect(at?.role).toEqual(gjAt);
    expect(at?.recipes[0]?.path).toBe('/chat?rezept=gj-insta-at');
  });

  it('offers the GJ Insta recipe and links the GJ Sharepics', () => {
    const gj = grueneJugendShortcut(roles, 'de-DE');
    expect(gj?.recipes).toEqual([
      { key: 'gj-insta', label: 'Insta GRÜNE JUGEND', path: '/chat?rezept=gj-insta' },
    ]);
    expect(gj?.links.map((l) => l.path)).toEqual([
      expect.stringContaining('kollektion=gruene-jugend'),
    ]);
  });
});

const bgst = { ebene: 'bund', rolle: 'Mitarbeiter*in Bundesgeschäftsstelle' };
const mdbBuero = { ebene: 'bund', rolle: 'Mitarbeiter*in MdB-Büro', abgeordnete: 'Lisa Badum' };

describe('bundesgeschaeftsstelleShortcut', () => {
  it('offers the five bgst recipes and the Bundesverband notebook on bgst', () => {
    const shortcut = bundesgeschaeftsstelleShortcut([bgst], 'bgst');
    expect(shortcut?.role).toEqual(bgst);
    expect(shortcut?.recipes.map((l) => l.path)).toEqual([
      '/chat?rezept=beschlusslage',
      '/chat?rezept=rechtsstand',
      '/chat?rezept=sprechzettel',
      '/chat?rezept=leitantrag',
      '/chat?rezept=presse-beschluss',
    ]);
    expect(shortcut?.links.map((l) => l.key)).toEqual([
      'gruene-notebook',
      'wahlpruefsteine-notebook',
    ]);
  });

  it('offers nothing where the bgst recipes are not on offer', () => {
    expect(bundesgeschaeftsstelleShortcut([bgst], 'production')).toBeNull();
    expect(bundesgeschaeftsstelleShortcut([mdbBuero], 'bgst')).toBeNull();
  });
});

describe('mdbBueroShortcut', () => {
  it('is named after the MP and offers the Bundestag recipes and notebooks', () => {
    const shortcut = mdbBueroShortcut([mdbBuero], 'production');
    expect(shortcut?.name).toBe('Büro Lisa Badum');
    expect(shortcut?.recipes.map((l) => l.key)).toEqual([
      'bundestagsrecherche',
      'rede',
      'buergermail',
    ]);
    expect(shortcut?.links.map((l) => l.key)).toEqual([
      'bundestagsfraktion-notebook',
      'bundestag-dip-notebook',
    ]);
  });

  it('falls back to "MdB-Büro" without an MP and drops notebooks the instance hides', () => {
    const shortcut = mdbBueroShortcut([{ ...mdbBuero, abgeordnete: '' }], 'bgst');
    expect(shortcut?.name).toBe('MdB-Büro');
    // bgst blendet `parlamente` aus.
    expect(shortcut?.links).toEqual([]);
    expect(mdbBueroShortcut([bgst], 'production')).toBeNull();
  });
});

describe('buildRoleShortcuts', () => {
  it('orders LV, bgst, MdB-Büro and GJ entries', () => {
    expect(
      buildRoleShortcuts([...roles, bgst, mdbBuero], 'de-DE', 'local').map((s) => s.key)
    ).toEqual([berlin.slug, 'bundesgeschaeftsstelle', 'mdb-buero', 'gruene-jugend']);
  });

  it('skips roles switched off for the sidebar, whose page stays', () => {
    const keys = [berlin.slug, 'gruene-jugend'];
    expect(buildRoleShortcuts(roles, 'de-DE', 'production').map((s) => s.key)).toEqual(keys);
    const hidden = roles.map((r) => (r === gjVorOrt ? { ...r, showInSidebar: false } : r));
    expect(buildRoleShortcuts(hidden, 'de-DE', 'production').map((s) => s.key)).toEqual([
      berlin.slug,
    ]);
    expect(allRoleShortcuts(hidden, 'de-DE', 'production').map((s) => s.key)).toEqual(keys);
    expect(
      roleHasSidebarShortcut({ ...gjVorOrt, showInSidebar: false }, 'de-DE', 'production')
    ).toBe(true);
  });
});
