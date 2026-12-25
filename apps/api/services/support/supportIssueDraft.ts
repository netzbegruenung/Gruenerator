/**
 * Drafts a GitHub issue from a support thread for an admin to review.
 *
 * Nothing here posts anywhere: the draft goes back to the admin dialog, and
 * only `createIssueForThread` sends what the admin approved. The thread is
 * scrubbed before the model sees it and the answer is scrubbed again.
 */
import {
  type FeedbackPageContext,
  SUPPORT_ISSUE_AREAS,
  type SupportIssueDraft,
  supportIssueDraftSchema,
  type SupportSenderRole,
} from '@gruenerator/contracts';
import { asc, eq } from 'drizzle-orm';

import { profiles } from '../../database/schema/core.js';
import { supportMessages, supportThreads } from '../../database/schema/support.js';
import { getDrizzleInstance } from '../../database/services/DrizzleService.js';
import { aiObject } from '../ai/generate.js';

import { type IssuePerson, scrubIssueText, scrubPageUrl } from './issueScrub.js';

/** Limits of `supportIssueCreateBodySchema`: the draft must be submittable as is. */
const ISSUE_TITLE_MAX = 200;
const ISSUE_BODY_MAX = 20000;

export class SupportIssueDraftError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SupportIssueDraftError';
  }
}

export interface IssueThreadInput {
  threadId: string;
  title: string;
  person: IssuePerson;
  messages: { role: SupportSenderRole; body: string; pageContext: FeedbackPageContext | null }[];
}

const SYSTEM = `You turn a support conversation from the Grünerator (an AI content platform of the German and Austrian Greens) into a GitHub issue for its public repository.

Rules:
- Write in English, even though the conversation is German.
- Never include names, e-mail addresses, phone numbers, or anything the person wrote about themselves or third parties. Refer to them as "the user". Do not quote personal content of their documents; describe it ("a PDF with a form").
- Keep placeholders like [redacted], [email] and [id] as they are.
- Body sections, in this order: "## Summary", "## Steps to reproduce", "## Expected", "## Actual", "## Environment". Write "Unknown" in a section the conversation does not answer; never invent steps.
- Always fill title and body, also for "no_issue" (a one-line summary is enough there).
- kind: "bug" for something broken, "feature" for a wish, "question" for a usage question that might reveal a docs gap, "no_issue" when nothing actionable is in the conversation. With "no_issue", give the reason in one sentence; otherwise reason is null.
- area: the part of the product it concerns.`;

const MODEL_SCHEMA = {
  type: 'object',
  properties: {
    kind: { type: 'string', enum: ['bug', 'feature', 'question', 'no_issue'] },
    title: { type: 'string', description: 'Short English issue title, max 200 characters.' },
    body: { type: 'string', description: 'English Markdown body with the five sections.' },
    area: { type: 'string', enum: [...SUPPORT_ISSUE_AREAS] },
    reason: { type: ['string', 'null'] },
  },
  required: ['kind', 'title', 'body', 'area', 'reason'],
};

function environmentLine(ctx: FeedbackPageContext, person: IssuePerson): string {
  const parts = [
    `page ${scrubPageUrl(ctx.url)}`,
    ctx.routeName ? `route ${scrubIssueText(ctx.routeName, person)}` : null,
    `browser ${ctx.userAgent}`,
    `viewport ${ctx.viewport.width}x${ctx.viewport.height}`,
    ctx.locale ? `locale ${ctx.locale}` : null,
    ctx.appVersion ? `app version ${ctx.appVersion}` : null,
  ];
  return parts.filter(Boolean).join(', ');
}

function buildPrompt(input: IssueThreadInput): string {
  const lines = [`Thread title: ${scrubIssueText(input.title, input.person)}`, ''];
  for (const message of input.messages) {
    lines.push(`[${message.role === 'user' ? 'user' : 'support'}]`);
    lines.push(scrubIssueText(message.body, input.person));
    if (message.pageContext) {
      lines.push(`(environment: ${environmentLine(message.pageContext, input.person)})`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

export async function draftIssueFromThread(input: IssueThreadInput): Promise<SupportIssueDraft> {
  const res = await aiObject<SupportIssueDraft>({
    lane: 'support_issue_draft',
    temperature: 0,
    system: SYSTEM,
    prompt: buildPrompt(input),
    toolName: 'issue_entwurf',
    toolDescription: 'Return the GitHub issue draft for this support thread.',
    schema: MODEL_SCHEMA,
    validate: (raw) => {
      const parsed = supportIssueDraftSchema.safeParse(raw);
      return parsed.success
        ? { ok: true, value: parsed.data }
        : {
            ok: false,
            error: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
          };
    },
    label: 'support:issue-draft',
  });
  if (!res.ok) throw new SupportIssueDraftError(res.error);

  const draft = res.data;
  const footer = `\n\n---\n_Reported via in-app support (admin thread \`${input.threadId}\`)._`;
  const body = scrubIssueText(draft.body, input.person).slice(0, ISSUE_BODY_MAX - footer.length);
  return {
    ...draft,
    title: scrubIssueText(draft.title, input.person).slice(0, ISSUE_TITLE_MAX),
    body: body + footer,
    reason: draft.reason === null ? null : scrubIssueText(draft.reason, input.person),
  };
}

/** Loads the thread and drafts its issue; null when the thread does not exist. */
export async function loadIssueThread(threadId: string): Promise<IssueThreadInput | null> {
  const db = getDrizzleInstance();
  const [thread] = await db
    .select({
      title: supportThreads.title,
      name: profiles.display_name,
      username: profiles.username,
      email: profiles.email,
    })
    .from(supportThreads)
    .innerJoin(profiles, eq(profiles.id, supportThreads.user_id))
    .where(eq(supportThreads.id, threadId));
  if (!thread) return null;
  const messages = await db
    .select({
      role: supportMessages.sender_role,
      body: supportMessages.body,
      pageContext: supportMessages.page_context,
    })
    .from(supportMessages)
    .where(eq(supportMessages.thread_id, threadId))
    .orderBy(asc(supportMessages.created_at));
  return {
    threadId,
    title: thread.title,
    person: { name: thread.name, username: thread.username, email: thread.email },
    messages,
  };
}

export async function draftIssueForThread(threadId: string): Promise<SupportIssueDraft | null> {
  const input = await loadIssueThread(threadId);
  return input ? draftIssueFromThread(input) : null;
}
