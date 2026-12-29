/**
 * What the composer's "+" menu offers.
 *
 * The menu used to render one flat "Funktionen" list built from every intent
 * that carried a mention, which mixed three unrelated things: making an artefact
 * (`@bildgenerieren`), looking a source up (`@bundestag`), and switching a
 * setting (`@recherche`). The split is now the registry's own `category`, so
 * these tests guard the two ways that can rot:
 *
 *  1. a retrieval intent leaking back into "Erstellen" (the pile returns), and
 *  2. a create-a-surface entry silently dropping out — those four live OUTSIDE
 *     the intent registry and were typeahead-only for exactly that reason.
 */

import { DEFAULT_INSTANCE_ID } from '@gruenerator/shared/instances';
import { describe, expect, it } from 'vitest';

import {
  filterMentionables,
  resolveMentionable,
  setMcpServerMentionables,
  setMentionInstance,
  setMentionLocale,
} from './mentionables';
import { creationMentionables, functionMentionables, quickSkillMentionables } from './plusMenu';

const mentions = (list: { mention: string }[]) => list.map((m) => m.mention);

describe('quickSkillMentionables', () => {
  it('shows the recipes a restricted product brings along', () => {
    setMentionInstance('greendesk');
    try {
      expect(mentions(quickSkillMentionables([]))).toEqual(
        expect.arrayContaining(['einladung', 'protokoll'])
      );
    } finally {
      setMentionInstance(DEFAULT_INSTANCE_ID);
    }
    expect(mentions(quickSkillMentionables([]))).not.toContain('einladung');
  });
});

describe('creationMentionables', () => {
  it('offers the generation intents', () => {
    const got = mentions(creationMentionables());
    // `@social` stand hier, bis `social_post` 08/2026 stillgelegt wurde: ein
    // Social-Post ist eine Textsorte und wird über die Rezepte gewählt.
    for (const slug of ['bildgenerieren', 'diagramm', 'pdf-erstellen', 'zusammenfassung']) {
      expect(got).toContain(slug);
    }
  });

  it('drops the web-only entries where there is no browser', () => {
    // `@sharepic` is `availability: 'web-only'` — the canvas editor that renders
    // it has no React Native runtime. This lane has no `document`, so it stands
    // in for the mobile bundle: the entry must not appear there.
    expect(mentions(creationMentionables())).not.toContain('sharepic');
  });

  it('offers the four create-a-surface entries that live outside the intent registry', () => {
    // These are `type: 'doc' | 'sheet' | 'presentation' | 'board'`, and the old
    // menu rendered `type: 'tool'` only — so they were reachable by typing and
    // nowhere else. Losing them again would be invisible in the UI.
    const got = mentions(creationMentionables());
    expect(got).toContain('dokument-erstellen');
    expect(got).toContain('tabelle-erstellen');
    expect(got).toContain('praesentation-erstellen');
    expect(got).toContain('board-erstellen');
  });

  it('offers no retrieval intent — looking something up is not a create action', () => {
    const got = mentions(creationMentionables());
    for (const slug of [
      'bundestag',
      'abgeordnetenwatch',
      'umfragen',
      'dokumente',
      'verlauf',
      'doku',
      'beispiele',
      'pressemitteilungen',
      'recherche',
      'deepresearch',
    ]) {
      expect(got).not.toContain(slug);
    }
  });

  it('does not offer the document PICKER, only document creation', () => {
    // `@docs` ("Dokument einfügen") is an attach action and sits in the menu's
    // first group; it shares `type: 'doc'` with `@dokument-erstellen`, so a
    // type-only filter would pull it in here too.
    expect(mentions(creationMentionables())).not.toContain('docs');
  });

  it('is locale-filtered like the rest of the menu', () => {
    setMentionLocale('de-AT');
    try {
      // `stadtbegruenen` is `audience: 'all'`, so it must survive the AT filter —
      // proving the list is filtered rather than emptied.
      expect(mentions(creationMentionables())).toContain('stadtbegruenen');
      expect(mentions(creationMentionables())).not.toContain('bundestag');
    } finally {
      setMentionLocale('de-DE');
    }
  });

  it('is a strict subset of the full function list', () => {
    const all = new Set(mentions(functionMentionables()));
    const creation = mentions(creationMentionables()).filter(
      // the four surface entries are not intent mentions
      (m) =>
        ![
          'dokument-erstellen',
          'tabelle-erstellen',
          'praesentation-erstellen',
          'board-erstellen',
        ].includes(m)
    );
    for (const slug of creation) expect(all).toContain(slug);
    expect(creation.length).toBeLessThan(all.size);
  });
});

describe('a product with fewer tools', () => {
  it('offers, finds and resolves only what it can create', () => {
    setMentionInstance('greendesk-local');
    try {
      const got = mentions(creationMentionables());
      for (const slug of [
        'dokument-erstellen',
        'tabelle-erstellen',
        'praesentation-erstellen',
        'board-erstellen',
      ]) {
        expect(got).toContain(slug);
        expect(resolveMentionable(slug)).not.toBeNull();
      }
      expect(got).not.toContain('sharepic');
      const { boards, docs } = filterMentionables('erstellen');
      expect(mentions([...boards, ...docs])).toEqual([
        'board-erstellen',
        'dokument-erstellen',
        'tabelle-erstellen',
        'praesentation-erstellen',
      ]);
    } finally {
      setMentionInstance(DEFAULT_INSTANCE_ID);
    }
  });

  it('calls the Nextcloud entry by its neutral name and keeps the mention', () => {
    setMentionInstance('greendesk-local');
    try {
      expect(filterMentionables('cloud').wolke.map((m) => m.title)).toEqual(['Cloud']);
      expect(resolveMentionable('wolke')?.title).toBe('Cloud');
    } finally {
      setMentionInstance(DEFAULT_INSTANCE_ID);
    }
    expect(resolveMentionable('wolke')?.title).toBe('Wolke');
  });

  it('finds and resolves a connected server', () => {
    setMentionInstance('greendesk-local');
    setMcpServerMentionables([{ id: 's1', name: 'Notion' }]);
    try {
      expect(resolveMentionable('notion')?.identifier).toBe('mcp:s1');
      expect(mentions(filterMentionables('notion').tools)).toEqual(['notion']);
    } finally {
      setMcpServerMentionables([]);
      setMentionInstance(DEFAULT_INSTANCE_ID);
    }
  });
});
