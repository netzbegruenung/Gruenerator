import { describe, expect, it } from 'vitest';

import {
  adminSupportThreadSummarySchema,
  supportIssueCreateBodySchema,
  supportIssueDraftSchema,
} from './support.js';

const summary = {
  id: 't1',
  title: 'Export hängt',
  status: 'open',
  lastMessageAt: null,
  preview: null,
  unread: false,
  userId: 'u1',
  userName: null,
  userEmail: null,
  unanswered: true,
};

describe('support issue schemas', () => {
  it('supportIssueDraftSchema rejects unknown area', () => {
    const result = supportIssueDraftSchema.safeParse({
      kind: 'bug',
      title: 'Export hangs',
      body: 'Steps',
      area: 'foo',
      reason: null,
    });
    expect(result.success).toBe(false);
  });

  it('supportIssueCreateBodySchema accepts a known area and kind', () => {
    const result = supportIssueCreateBodySchema.safeParse({
      kind: 'feature',
      title: 'Add export',
      body: 'Body',
      area: 'ai-providers',
    });
    expect(result.success).toBe(true);
  });

  it('adminSupportThreadSummarySchema accepts githubIssue null', () => {
    expect(adminSupportThreadSummarySchema.parse({ ...summary, githubIssue: null })).toHaveProperty(
      'githubIssue',
      null
    );
    expect(adminSupportThreadSummarySchema.safeParse(summary).success).toBe(false);
  });

  it('supportIssueDraftSchema accepts an empty title and body for no_issue', () => {
    const result = supportIssueDraftSchema.safeParse({
      kind: 'no_issue',
      title: '',
      body: '',
      area: 'web',
      reason: 'Usage question.',
    });
    expect(result.success).toBe(true);
  });
});
