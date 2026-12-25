import { checkCloudShareLink, parseCloudShareLink } from '@gruenerator/shared/utils';

import { type ParsedShareLink, type ShareLink, type ShareLinkValidationResult } from '../types';

/**
 * Die Zerlegung liegt in `@gruenerator/shared/utils` — dieselbe, die das Backend
 * benutzt. Hier bleibt nur der deutsche Wortlaut, weil er im Einrichtungs-
 * Assistenten steht.
 */
export function validateShareLink(url: string): ShareLinkValidationResult {
  const check = checkCloudShareLink(url);
  if (check.ok) {
    return {
      isValid: true,
      shareToken: check.parsed.shareToken,
      baseUrl: check.parsed.baseUrl,
      error: null,
    };
  }
  const errors: Record<typeof check.problem, string> = {
    empty: 'Share link ist erforderlich',
    not_a_url: 'Ungültiges Nextcloud Share-Link Format',
    no_share_token: 'Ungültiges Nextcloud Share-Link Format',
  };
  return { isValid: false, error: errors[check.problem] };
}

export function parseShareLink(url: string): ParsedShareLink | null {
  return parseCloudShareLink(url);
}

const UNNAMED = 'Unbenannter Ordner';

/** Ohne eigenen Namen stehen die letzten Zeichen des Links dabei, damit zwei Ordner unterscheidbar bleiben. */
export function generateDisplayName(shareLink: ShareLink): string {
  const label = shareLink.label?.trim();
  if (label) return label;
  const token = shareLink.share_link && parseShareLink(shareLink.share_link)?.shareToken;
  return token ? `${UNNAMED} (…${token.slice(-5)})` : UNNAMED;
}

export function generateDisplayUrl(shareLink: ShareLink): string {
  if (shareLink.share_link) {
    return shareLink.share_link.replace(/^https?:\/\//, '');
  }
  return 'Ungültige URL';
}
