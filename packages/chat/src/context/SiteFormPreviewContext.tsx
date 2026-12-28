'use client';

import { createContext, type ComponentType } from 'react';

import type { SiteFormChoice, SiteFormProposal } from '@gruenerator/contracts';

/**
 * Draws one design of a proposed link page or card. The host supplies it: the page renderer lives
 * in `@gruenerator/sites`, which this package does not import. Without it the card names the designs.
 */
export const SiteFormPreviewContext = createContext<ComponentType<{
  proposal: SiteFormProposal;
  choice: SiteFormChoice;
}> | null>(null);
