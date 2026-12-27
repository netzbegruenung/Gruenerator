import { describe, expect, it } from 'vitest';

import { renderFootageBrief } from '../footageBrief.js';
import { findTakeGroups } from '../takeGroups.js';
import { buildTranscriptUnits } from '../transcriptUnits.js';

import { radwegUnits } from './fixtures.js';

describe('findTakeGroups', () => {
  const units = [...radwegUnits().values()];
  const groups = findTakeGroups(units);
  const groupOf = (id: string) => groups.find((g) => g.unitIds.includes(id));

  it('groups both attempts at the introduction and prefers the second', () => {
    const intro = groupOf('c1.s2');
    expect(intro?.unitIds).toContain('c1.s5');
    expect(intro?.preferred).toBe('c1.s5');
  });

  it('groups the aborted request with its full restart', () => {
    const request = groupOf('c1.s9');
    expect(request?.unitIds).toEqual(['c1.s9', 'c1.s11']);
    expect(request?.preferred).toBe('c1.s11');
  });

  it('groups the withdrawn CSU sentence with the softer one and prefers the latter', () => {
    const csu = groupOf('c1.s12');
    expect(csu?.unitIds).toContain('c1.s16');
    expect(csu?.preferred).toBe('c1.s16');
  });

  it('leaves short chatter alone', () => {
    expect(groupOf('c1.s1')).toBeUndefined();
  });
});

describe('the same greeting in several clips', () => {
  const greeting = (clipId: string, text: string) =>
    buildTranscriptUnits(
      clipId,
      text.split(' ').map((word, i) => ({ word, start: i * 0.4, end: i * 0.4 + 0.3 }))
    );
  const units = [
    ...greeting('c1', 'Frohe Weihnachten und ein gutes neues Jahr!'),
    ...greeting('c2', 'Frohe Weihnachten und ein neues Jahr!'),
    ...greeting('c3', 'Euch frohe Weihnachten und ein gutes neues Jahr!'),
  ];
  const people = (...n: (number | null)[]) => new Map(n.map((p, i) => [`c${i + 1}`, p]));
  const ids = (speakers?: Map<string, number | null>) =>
    findTakeGroups(units, speakers).map((g) => g.unitIds);

  it('is one statement as long as nobody knows who speaks, or it is one person', () => {
    expect(ids()).toEqual([['c1.s1', 'c2.s1', 'c3.s1']]);
    expect(ids(people(1, 1, 1))).toEqual([['c1.s1', 'c2.s1', 'c3.s1']]);
  });

  it('stays apart for different people', () => {
    expect(ids(people(1, 2, 3))).toEqual([]);
    expect(ids(people(1, 2, 1))).toEqual([['c1.s1', 'c3.s1']]);
  });

  it('does not link two people through a clip nobody is known in', () => {
    expect(ids(people(1, null, 2))).toEqual([['c1.s1', 'c2.s1']]);
  });

  it('names the people to the model only when there are several', () => {
    const clip = (id: string, speaker: number | null) => ({
      id,
      role: 'footage' as const,
      duration: 4,
      quality: [],
      speaker,
    });
    expect(renderFootageBrief([clip('c1', 1), clip('c2', 2)], units, [])).toContain(
      '## Clip c2 (4 s, Person 2)'
    );
    expect(renderFootageBrief([clip('c1', 1), clip('c2', 1)], units, [])).not.toContain('Person');
  });
});
