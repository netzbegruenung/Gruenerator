import { describe, expect, it } from 'vitest';

import { EARLY_ACCESS_FEATURES, earlyAccessFeatureSchema } from './earlyAccess.js';
import { mailInboxMessageSummarySchema } from './mailInbox.js';
import { notificationTypeSchema, pushPriorityOf } from './notifications.js';

const summary = {
  id: '0b1f6f2e-6c0a-4a53-9c3f-1f9d0f2b7a11',
  slugSuffix: 'a1b2c3',
  status: 'accepted',
  rejectReason: null,
  from: 'eva@example.org',
  subject: null,
  receivedAt: '2027-01-02T10:00:00.000Z',
  attachmentCount: 0,
  spamSuspect: false,
  canConfirmSender: false,
};

describe('Mail-Eingang contract', () => {
  it('registers the feature and the notification type', () => {
    expect(earlyAccessFeatureSchema.parse('mail-eingang')).toBe('mail-eingang');
    expect(EARLY_ACCESS_FEATURES['mail-eingang']).toEqual({
      title: 'Mail-Eingang',
      path: '/mail-eingang',
    });
    expect(notificationTypeSchema.parse('mail_inbox_message')).toBe('mail_inbox_message');
    expect(pushPriorityOf('mail_inbox_message')).toBe('high');
  });

  it('knows only accepted and rejected mails', () => {
    expect(mailInboxMessageSummarySchema.safeParse(summary).success).toBe(true);
    expect(mailInboxMessageSummarySchema.safeParse({ ...summary, status: 'pending' }).success).toBe(
      false
    );
  });
});
