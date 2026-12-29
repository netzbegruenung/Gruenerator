import { describe, expect, it } from 'vitest';

import { isSkillOfProduct } from './productRecipes.js';
import { isSkillOfferedIn } from './skillInstances.js';
import { resolveSkillMention } from './skills/index.js';
import { SKILLS } from './skills/index.generated.js';

const MENTIONS = ['mitteilung', 'rundbrief', 'einladung', 'stellungnahme', 'protokoll'];

describe('Greendesk recipes', () => {
  it.each(['greendesk', 'greendesk-local'] as const)('%s offers exactly five', (instance) => {
    const offered = SKILLS.filter((s) => isSkillOfferedIn(s, instance)).map((s) => s.mention);
    expect(offered.sort()).toEqual([...MENTIONS].sort());
    expect(SKILLS.filter((s) => isSkillOfProduct(s, 'greendesk'))).toHaveLength(5);
  });

  it.each(['production', 'beta', 'bgst', 'local'] as const)('%s offers none', (instance) => {
    const offered = SKILLS.filter((s) => isSkillOfferedIn(s, instance)).map((s) => s.mention);
    expect(offered.filter((m) => MENTIONS.includes(m))).toEqual([]);
  });

  it('leaves the names free for the Grünerator', () => {
    for (const mention of MENTIONS) expect(resolveSkillMention(mention)).toBeNull();
  });
});
