import { isSkillOfProduct, SKILLS, type Skill } from '@gruenerator/shared/agents';

import { env } from '../../config/env.js';

/** The system recipes this process's product carries. */
export const PRODUCT_SKILLS: readonly Skill[] = (SKILLS as readonly Skill[]).filter((s) =>
  // The fallback is for tests that mock `env` with only the fields they read.
  isSkillOfProduct(s, env.PRODUCT ?? 'gruenerator')
);
