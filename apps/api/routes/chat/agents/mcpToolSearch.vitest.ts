import { describe, expect, it } from 'vitest';

import { rankTools, tokenize, type SearchableTool } from './mcpToolSearch.js';

const t = (remoteName: string, description = '', paramNames: string[] = []): SearchableTool => ({
  providerName: `mbc81735d__${remoteName}`,
  remoteName,
  description,
  paramNames,
});

// Names from the live Brevo listing of 09.12.2026 (#6445).
const BREVO = [
  t('contact_import_export_create_doi_contact', 'Create a contact with double opt-in'),
  t('contacts_get_contacts', 'Get all the contacts', ['limit', 'offset']),
  t('email_campaign_management_create_email_campaign', 'Create an email campaign'),
  t('email_campaign_management_get_email_campaigns', 'Return all your created email campaigns', [
    'status',
    'limit',
  ]),
  t(
    'sms_campaigns_get_sms_campaigns',
    'Returns the information for all your created SMS campaigns'
  ),
  t('email_campaign_management_send_email_campaign_now', 'Send an email campaign immediately'),
  t('senders_get_senders', 'Get the list of all your senders'),
];

describe('tokenize', () => {
  it('splits snake_case, camelCase and punctuation', () => {
    expect(tokenize('getEmailCampaigns')).toEqual(['get', 'email', 'campaigns']);
    expect(tokenize('E-Mail-Kampagnen')).toEqual(['mail', 'kampagnen']);
    expect(tokenize('email_campaign_management')).toEqual(['email', 'campaign', 'management']);
  });
});

describe('rankTools', () => {
  it('finds the campaign list the 80-tool cap used to drop', () => {
    // Create and get tie on these words; both are released and the model
    // picks — the point is that the list is among the first hits.
    const hits = rankTools('email campaigns', BREVO).map((h) => h.remoteName);
    expect(hits.slice(0, 2)).toContain('email_campaign_management_get_email_campaigns');
    expect(hits).not.toContain('contacts_get_contacts');
  });

  it('matches singular against plural in both directions', () => {
    expect(rankTools('contact', BREVO).map((h) => h.remoteName)).toContain('contacts_get_contacts');
    expect(rankTools('campaign', BREVO)).toHaveLength(4);
  });

  it('does not treat a short stem as a plural („send" is not „senders")', () => {
    expect(rankTools('senders', BREVO).map((h) => h.remoteName)).toEqual(['senders_get_senders']);
  });

  it('an exact tool name wins outright, remote or namespaced', () => {
    expect(rankTools('contacts_get_contacts', BREVO)).toEqual([BREVO[1]]);
    expect(rankTools('mbc81735d__contacts_get_contacts', BREVO)).toEqual([BREVO[1]]);
  });

  it('weights a name match above a description match', () => {
    const hits = rankTools('sms', BREVO).map((h) => h.remoteName);
    expect(hits).toEqual(['sms_campaigns_get_sms_campaigns']);
  });

  it('returns nothing for an empty or unmatched query, and honours the limit', () => {
    expect(rankTools('   ', BREVO)).toEqual([]);
    expect(rankTools('rechnung', BREVO)).toEqual([]);
    expect(rankTools('campaign', BREVO, 2)).toHaveLength(2);
  });
});
