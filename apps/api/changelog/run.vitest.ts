import { describe, expect, it, vi } from 'vitest';

import { collect, type CollectDeps, propose } from './run.js';
import { type Deployed, type Input, type Result } from './schemas.js';

const [c1, c2, c3] = ['1', '2', '3'].map((n) => n.repeat(40));
const history = [c1, c2, c3, 'origin/master'];
const at = (web: string, api: string): Deployed => ({ web, api });

function deps(overrides: Partial<CollectDeps> = {}): CollectDeps {
  return {
    listMergedPrs: () => [{ number: 7, mergeSha: c2, files: ['apps/web/a.tsx'] }],
    filters: (image, file) => file.startsWith(`apps/${image}/`),
    isAncestor: (a, b) => history.indexOf(a) <= history.indexOf(b),
    readPr: (number) => Promise.resolve({ title: `feat: change ${number}`, body: 'Text' }),
    ...overrides,
  };
}

describe('collect', () => {
  it('describes the PRs that are newly live', async () => {
    const input = await collect(at(c1, c1), at(c3, c3), deps());
    expect(input).toEqual({
      before: at(c1, c1),
      now: at(c3, c3),
      prs: [
        {
          number: 7,
          title: 'feat: change 7',
          body: 'Text',
          mergeSha: c2,
          files: ['apps/web/a.tsx'],
        },
      ],
    });
  });

  it('stops when nothing new is live', async () => {
    const readPr = vi.fn();
    expect(await collect(at(c3, c3), at(c3, c3), deps({ readPr }))).toBeNull();
    expect(readPr).not.toHaveBeenCalled();
  });

  it('stops when only internal work is live', async () => {
    const readPr = () => Promise.resolve({ title: 'chore: x', body: '' });
    expect(await collect(at(c1, c1), at(c3, c3), deps({ readPr }))).toBeNull();
  });

  it('stops on a rollback', async () => {
    expect(await collect(at(c2, c2), at(c1, c3), deps())).toBeNull();
  });

  it('fails when a deployed commit is not on master', async () => {
    const isAncestor: CollectDeps['isAncestor'] = (a, b) =>
      b !== 'origin/master' && history.indexOf(a) <= history.indexOf(b);
    await expect(collect(at(c1, c1), at(c3, c3), deps({ isAncestor }))).rejects.toThrow(
      /not on master/
    );
  });
});

describe('propose', () => {
  const page = '# Was ist neu\n\nEinleitung.\n';
  const input: Input = { before: at(c1, c1), now: at(c3, c2), prs: [] };
  const held = [
    {
      feature: 'Kalender',
      gate: 'adminToolsGate.tsx GATED_TOOLS',
      reason: 'test phase',
      prs: [{ number: 8, summary: 'Nutzen', audience: 'all' as const }],
    },
  ];
  const result: Result = {
    entry: {
      neu: [{ title: 'Titel', text: 'Text.', doc: null, audience: 'all', prs: [7] }],
      verbessert: [],
      leftOut: [{ number: 10, reason: 'too small' }],
    },
    held,
    dropped: [{ number: 9, reason: 'internal, fixes #4711 for @someone' }],
  };

  it('writes nothing when no entry is visible', () => {
    const nothing = { ...result, entry: { neu: [], verbessert: [], leftOut: [] } };
    expect(propose(input, nothing, page, 'X')).toBeNull();
  });

  it('stores the deployed commits and the held features together with the entry', () => {
    const proposal = propose(input, result, page, '1. Januar 2027');
    expect(proposal?.page).toContain('## 1. Januar 2027\n\n**Neu: Titel.** Text.');
    expect(proposal?.state).toEqual({ web: c3, api: c2, held });
  });

  it('lists announced, held and left out PRs with reasons in the PR body', () => {
    const body = propose(input, result, page, 'X')?.prBody ?? '';
    expect(body).toMatch(/Announced[\s\S]*Titel[\s\S]*#7/);
    expect(body).toMatch(/Held back[\s\S]*Kalender[\s\S]*test phase[\s\S]*GATED_TOOLS[\s\S]*#8/);
    expect(body).toMatch(/Left out[\s\S]*#9[\s\S]*internal[\s\S]*#10[\s\S]*too small/);
  });

  it('neither closes issues nor notifies people through quoted reasons', () => {
    const body = propose(input, result, page, 'X')?.prBody ?? '';
    expect(body).not.toContain('#4711');
    expect(body).not.toContain('@someone');
  });

  it('stays below the size GitHub accepts', () => {
    const dropped = Array.from({ length: 900 }, (_, i) => ({
      number: i + 100,
      reason: 'x'.repeat(200),
    }));
    const body = propose(input, { ...result, dropped }, page, 'X')?.prBody ?? '';
    expect(body.length).toBeLessThan(65_536);
    expect(body).toContain('workflow summary');
  });
});
