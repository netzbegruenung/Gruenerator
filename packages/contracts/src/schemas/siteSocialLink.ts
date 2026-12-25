import { type SitesSocialPlatform } from './sites.js';

/** Where a bare name points on each network. Mastodon names carry their own server. */
const PROFILE_URL: Record<Exclude<SitesSocialPlatform, 'mastodon'>, (name: string) => string> = {
  instagram: (name) => `https://www.instagram.com/${name}/`,
  facebook: (name) => `https://www.facebook.com/${name}`,
  twitter: (name) => `https://x.com/${name}`,
  linkedin: (name) => `https://www.linkedin.com/in/${name}`,
  youtube: (name) => `https://www.youtube.com/@${name}`,
};

const BARE_NAME = /^@?([A-Za-z0-9._-]{1,100})$/;
const MASTODON_HANDLE = /^@?([A-Za-z0-9_]{1,30})@([A-Za-z0-9.-]+\.[A-Za-z]{2,})$/;
/**
 * A web address without its scheme: a host with a path (`instagram.com/anna`) or starting with
 * `www.`. A host alone is read as a name: `max.muster` is an Instagram name, not a domain.
 */
const SCHEMELESS = /^(?:www\.\S+|[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}[/?#]\S*)$/;

/**
 * A social link as people type it, made into the address it means: `anna`, `@anna` and
 * `instagram.com/anna` become `https://www.instagram.com/anna/` or the network's own form,
 * `@anna@mastodon.social` becomes `https://mastodon.social/@anna`. A full address and anything
 * it cannot read stay as they are.
 */
export function completeSocialLink(platform: SitesSocialPlatform, value: string): string {
  const input = value.trim();
  if (input === '' || /^[a-z][a-z0-9+.-]*:/i.test(input)) return input;
  if (platform === 'mastodon') {
    const handle = MASTODON_HANDLE.exec(input);
    if (handle) return `https://${handle[2]!.toLowerCase()}/@${handle[1]}`;
  } else {
    const name = BARE_NAME.exec(input);
    if (name && !SCHEMELESS.test(input)) return PROFILE_URL[platform](name[1]!);
  }
  return SCHEMELESS.test(input) ? `https://${input}` : input;
}
