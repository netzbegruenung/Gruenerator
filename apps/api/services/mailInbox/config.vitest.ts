import { beforeEach, describe, expect, it, vi } from 'vitest';

import { mailInboxConfig } from './config.js';

const env = vi.hoisted((): Record<string, string | undefined> => ({}));
vi.mock('../../config/env.js', () => ({ env }));

const FULL = {
  MAIL_INBOX_DOMAIN: 'post.example.org',
  MAIL_INBOX_IMAP_HOST: 'imap.example.org',
  MAIL_INBOX_IMAP_USER: 'inbox@example.org',
  MAIL_INBOX_IMAP_PASSWORD: 'test-password',
  MAIL_INBOX_AUTHSERV_ID: 'mx.example.org',
};

describe('mailInboxConfig', () => {
  beforeEach(() => {
    Object.assign(env, FULL);
  });

  it('returns the five values', () => {
    expect(mailInboxConfig()).toEqual({
      domain: 'post.example.org',
      imapHost: 'imap.example.org',
      imapUser: 'inbox@example.org',
      imapPassword: 'test-password',
      authservId: 'mx.example.org',
    });
  });

  it.each(Object.keys(FULL))('is off when %s is missing or blank', (key) => {
    env[key] = undefined;
    expect(mailInboxConfig()).toBeNull();
    env[key] = '';
    expect(mailInboxConfig()).toBeNull();
    env[key] = '   ';
    expect(mailInboxConfig()).toBeNull();
  });
});
