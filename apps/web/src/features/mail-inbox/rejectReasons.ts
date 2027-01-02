import { type MailInboxRejectReason } from '@gruenerator/contracts';

export const REJECT_REASON_LABELS: Record<MailInboxRejectReason, string> = {
  sender_unconfirmed: 'Absender nicht bestätigt',
  not_authentic: 'Absender ließ sich nicht prüfen',
  too_large: 'Mail größer als 25 MB',
  quota: 'Tagesgrenze von 50 Mails erreicht',
  processing_failed: 'Mail konnte nicht verarbeitet werden',
};
