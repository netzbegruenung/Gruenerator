/**
 * Ends one share from the "Geteilte Inhalte" list by calling the kind's own
 * share route — the same call its share dialog makes, so ownership checks and
 * side effects (Marktplatz listing, link permissions) stay in one place.
 *
 * The map is exhaustive over `SharedContentKind`: a new kind in the contract
 * enum does not compile until it says how its share ends.
 */
import { type SharedContentItem, type SharedContentKind } from '@gruenerator/contracts';

import { getContractsClient } from './contractsClient.js';

type Revoke = (ref: string) => Promise<{ status: number }>;

const REVOKE = {
  chat_thread: (threadId) =>
    getContractsClient().chatThreadSharing.updateShareMode({
      params: { threadId },
      body: { shareMode: 'private' },
    }),
  document: (id) =>
    getContractsClient().docs.setShareMode({ params: { id }, body: { mode: 'private' } }),
  explainable: (id) =>
    getContractsClient().explainables.updateShare({
      params: { id },
      body: { shareMode: 'private' },
    }),
  notebook: (id) =>
    getContractsClient().notebookSharing.setShareMode({
      params: { id },
      body: { mode: 'private' },
    }),
  // A transfer has no private state — ending it moves it to the Papierkorb.
  transfer: (shareToken) => getContractsClient().sharesRead.deleteShare({ params: { shareToken } }),
  site: (id) =>
    getContractsClient().sites.publishSite({ params: { id }, body: { publish: false } }),
  agent: (identifier) =>
    getContractsClient().userAgentsSharing.setShareMode({
      params: { identifier },
      body: { mode: 'private' },
    }),
  recipe: (mention) =>
    getContractsClient().userTextForms.setShareMode({
      params: { mention },
      body: { mode: 'private' },
    }),
  // Same body as the template editor's "Privat machen".
  template: (id) =>
    getContractsClient().userTemplates.update({
      params: { id },
      body: { is_private: true, status: 'draft' },
    }),
} satisfies Record<SharedContentKind, Revoke>;

export class RevokeShareError extends Error {
  constructor(readonly status: number) {
    super(`revoking share failed with status ${status}`);
    this.name = 'RevokeShareError';
  }
}

export async function revokeSharedContent(
  item: Pick<SharedContentItem, 'kind' | 'ref'>
): Promise<void> {
  const { status } = await REVOKE[item.kind](item.ref);
  if (status < 200 || status >= 300) throw new RevokeShareError(status);
}
