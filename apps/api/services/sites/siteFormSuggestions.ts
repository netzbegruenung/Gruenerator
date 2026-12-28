import {
  type SiteFormField,
  type SiteFormProposalPage,
  type SiteFormSuggestion,
} from '@gruenerator/contracts';

/** A value the model read in an earlier chat; it only counts once found there word for word. */
export interface ChatFinding {
  field: SiteFormField;
  value: string;
  threadId: string;
}

/**
 * What the person could take over: details from their own sites and checked findings from earlier
 * chats. Never for a chat others can read, and never for a field the person filled in themselves.
 */
export function suggestFormFields(_input: {
  userId: string;
  threadId: string | null;
  inProject: boolean;
  known: SiteFormProposalPage;
  findings: readonly ChatFinding[];
}): Promise<SiteFormSuggestion[]> {
  return Promise.resolve([]);
}
