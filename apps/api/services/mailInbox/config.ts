import { env } from '../../config/env.js';

export interface MailInboxConfig {
  domain: string;
  imapHost: string;
  imapUser: string;
  imapPassword: string;
  authservId: string;
}

/** `null` turns the feature off: one of the five variables is missing or blank. */
export function mailInboxConfig(): MailInboxConfig | null {
  const domain = env.MAIL_INBOX_DOMAIN?.trim();
  const imapHost = env.MAIL_INBOX_IMAP_HOST?.trim();
  const imapUser = env.MAIL_INBOX_IMAP_USER?.trim();
  const imapPassword = env.MAIL_INBOX_IMAP_PASSWORD?.trim();
  const authservId = env.MAIL_INBOX_AUTHSERV_ID?.trim();
  if (!domain || !imapHost || !imapUser || !imapPassword || !authservId) return null;
  return { domain, imapHost, imapUser, imapPassword, authservId };
}
