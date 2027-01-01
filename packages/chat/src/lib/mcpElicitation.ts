import {
  type McpElicitation,
  type McpElicitationAnswer,
  type McpElicitationContent,
  type McpElicitationField,
  type McpElicitationOutcome,
} from '@gruenerator/contracts';

import { useChatConfigStore } from '../stores/chatConfigStore';

/** A connected server's question as a message carries it (`custom.elicitations`). */
export type ElicitationCard = McpElicitation & { outcome?: McpElicitationOutcome };

/** What the form holds: raw input text, ticked options, or a switch. */
export type ElicitationValue = string | boolean | string[];
export type ElicitationValues = Record<string, ElicitationValue>;

/** ISO moment as `datetime-local` shows it, in the person's own time zone. */
function toLocalInput(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export function initialElicitationValues(
  fields: readonly McpElicitationField[]
): ElicitationValues {
  return Object.fromEntries(
    fields.map((field): [string, ElicitationValue] => {
      switch (field.type) {
        case 'boolean':
          return [field.name, field.default ?? false];
        case 'multiselect':
          return [field.name, field.default ?? []];
        case 'number':
          return [field.name, field.default == null ? '' : String(field.default)];
        case 'text':
          return [
            field.name,
            field.format === 'date-time' && field.default
              ? toLocalInput(field.default)
              : (field.default ?? ''),
          ];
        case 'select':
          return [field.name, field.default ?? ''];
      }
    })
  );
}

/** The answer in the server's types. Empty fields are left out, not sent as ''. */
export function toElicitationContent(
  fields: readonly McpElicitationField[],
  values: ElicitationValues
): McpElicitationContent {
  const content: McpElicitationContent = {};
  for (const field of fields) {
    const value = values[field.name];
    if (value == null || value === '') continue;
    if (field.type === 'number') content[field.name] = Number(value);
    else if (field.type === 'text' && field.format === 'date-time' && typeof value === 'string')
      content[field.name] = new Date(value).toISOString();
    else content[field.name] = value;
  }
  return content;
}

export function elicitationOutcomeLabel(
  mode: McpElicitation['mode'],
  outcome: McpElicitationOutcome
): string {
  switch (outcome) {
    case 'accept':
      return mode === 'url' ? 'Seite geöffnet' : 'Antwort gesendet';
    case 'decline':
      return 'Abgelehnt';
    case 'timeout':
      return 'Nicht rechtzeitig beantwortet';
    case 'cancel':
      return 'Nicht mehr offen';
  }
}

const FAILED = 'Die Antwort kam nicht an. Bitte versuch es noch einmal.';

export type ElicitationAnswerOutcome =
  { status: 'sent' } | { status: 'gone' } | { status: 'error'; message: string };

export async function answerElicitation(
  elicitationId: string,
  answer: McpElicitationAnswer
): Promise<ElicitationAnswerOutcome> {
  try {
    const { fetch: configFetch, endpoints } = useChatConfigStore.getState();
    const response = await configFetch(
      `${endpoints.elicitations}/${encodeURIComponent(elicitationId)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(answer),
      }
    );
    if (response.ok) return { status: 'sent' };
    if (response.status === 404) return { status: 'gone' };
    // swallow-ok: a non-JSON error body falls back to the generic message, which the card shows.
    const data = (await response.json().catch(() => null)) as { error?: string } | null;
    return { status: 'error', message: data?.error || FAILED };
  } catch (err) {
    console.warn('[mcpElicitation] answering failed:', err);
    return { status: 'error', message: FAILED };
  }
}

/** Only the web draws the card; the app would leave the server waiting for nobody. */
export function rendersElicitation(): boolean {
  return useChatConfigStore.getState().platform === 'web';
}
