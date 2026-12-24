import { isSkillOfProduct, SKILLS, type Skill } from '@gruenerator/shared/agents';

import { env } from '../../config/env.js';

/** The system recipes this process's product carries. */
export const PRODUCT_SKILLS: readonly Skill[] = (SKILLS as readonly Skill[]).filter((s) =>
  isSkillOfProduct(s, env.PRODUCT)
);
