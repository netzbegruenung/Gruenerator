import { LINK_PAGE_NAME, siteFormLabel } from '@gruenerator/contracts';
import { SKILLS, type Skill } from '@gruenerator/shared/agents';
import { describe, expect, it } from 'vitest';

import { DEFERRABLE_GROUPS } from '../../routes/chat/services/agenticLoop/toolScope.js';

import { CODE_RECIPE_BODIES } from './codeRecipes.js';

const MENTIONS = ['website', 'linktree', 'visitenkarte-digital'] as const;
/** Every tool a site recipe may name; `ask_human` is mounted by the loop itself. */
const TOOLS = new Set<string>([...DEFERRABLE_GROUPS.flatMap((g) => [...g.tools]), 'ask_human']);

const bodyOf = (mention: string): string => CODE_RECIPE_BODIES[mention]?.({ kinds: [] }) ?? '';
const ALL: readonly Skill[] = SKILLS;
const skillOf = (mention: string) => ALL.find((s) => s.mention === mention);

describe('site recipes', () => {
  it.each(MENTIONS)('%s is a method recipe for both countries, with its body in code', (m) => {
    expect(skillOf(m)).toMatchObject({ rolle: 'methode', audience: 'all' });
    expect(bodyOf(m)).not.toBe('');
  });

  it.each(MENTIONS)('%s names only tools that exist', (m) => {
    const named = [...bodyOf(m).matchAll(/`([a-z]+(?:_[a-z]+)+)`/g)].map((hit) => hit[1]!);
    const recommended = [...(skillOf(m)?.recommendedTools ?? [])];
    expect(named.length).toBeGreaterThan(0);
    expect([...named, ...recommended].filter((t) => !TOOLS.has(t))).toEqual([]);
  });

  // One body serves de-DE and de-AT, so it names no level of the German party.
  it.each(MENTIONS)('%s names no German party level', (m) => {
    expect(bodyOf(m)).not.toMatch(/Kreisverband|Ortsverband|Landesverband|\b(?:KV|OV|LV)\b/);
  });

  it.each(['linktree', 'visitenkarte-digital'] as const)('%s stays within ten lines', (m) => {
    expect(bodyOf(m).split('\n').length).toBeLessThanOrEqual(10);
  });

  it('uses the visible names from the contracts', () => {
    expect(skillOf('linktree')?.title).toBe(LINK_PAGE_NAME);
    expect(bodyOf('linktree')).toContain(LINK_PAGE_NAME);
    expect(bodyOf('visitenkarte-digital')).toContain(
      siteFormLabel({ kind: 'card', design: 'karte' } as Parameters<typeof siteFormLabel>[0])
    );
  });
});
