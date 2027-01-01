/** @jsxRuntime automatic @jsxImportSource react */
import { type ComponentType } from 'react';
import {
  FaEnvelope,
  FaFacebook,
  FaInstagram,
  FaLinkedin,
  FaMastodon,
  FaPhone,
  FaXTwitter,
  FaYoutube,
} from 'react-icons/fa6';

import {
  completeSocialLink,
  type PublishedSiteSnapshot,
  type SitesSocialPlatform,
  sitesSocialPlatformSchema,
} from '@gruenerator/contracts';

import { type siteCopy } from '../model/copy.js';
import { safeHref, telHref } from '../model/links.js';

type Icon = ComponentType<{ 'aria-hidden'?: boolean; className?: string }>;

const SOCIAL_ICONS: Record<SitesSocialPlatform, Icon> = {
  instagram: FaInstagram,
  facebook: FaFacebook,
  twitter: FaXTwitter,
  linkedin: FaLinkedin,
  mastodon: FaMastodon,
  youtube: FaYoutube,
};

type Entry = { key: string; field: string; href: string | null; label: string; Icon: Icon };

const PILL =
  'site:flex site:size-11 site:items-center site:justify-center site:rounded-pill site:motion-safe:transition-transform site:motion-safe:duration-[150ms] site:motion-safe:hover:-translate-y-0.5';
const FILLED = `${PILL} site:bg-action site:text-action-ink`;
// A way the editor still waits for: an outline, not a faded pill (opacity would eat contrast).
const EMPTY = `${PILL} site:border-2 site:border-dashed site:border-current`;

/** The ways to reach the person that the contact block lists, in this order. */
export function contactEntries(
  snapshot: Pick<PublishedSiteSnapshot, 'contact_email' | 'contact_phone' | 'social_links'>,
  copy: ReturnType<typeof siteCopy>,
  editing: boolean
): Entry[] {
  const email = snapshot.contact_email.trim();
  const mail = email === '' ? null : safeHref(`mailto:${email}`);
  const phone = snapshot.contact_phone.trim();
  const tel = phone === '' ? null : telHref(phone);
  const entries: Entry[] = [];
  // The editor keeps a place for e-mail and phone, so a click on it opens their fields.
  if (mail || editing) {
    const label = mail ? `${copy.email}: ${email}` : copy.editEmail;
    entries.push({ key: 'mail', field: 'contact_email', href: mail, label, Icon: FaEnvelope });
  }
  if (tel || editing) {
    const label = tel ? `${copy.phone}: ${phone}` : copy.editPhone;
    entries.push({ key: 'phone', field: 'contact_phone', href: tel, label, Icon: FaPhone });
  }
  for (const platform of sitesSocialPlatformSchema.options) {
    const link = snapshot.social_links[platform];
    // Typed before the editor completed links: `instagram.com/anna` still reaches the profile.
    const href = link ? safeHref(completeSocialLink(platform, link)) : null;
    if (!href) continue;
    const field = `social_links.${platform}`;
    entries.push({
      key: platform,
      field,
      href,
      label: copy[platform],
      Icon: SOCIAL_ICONS[platform],
    });
  }
  return entries;
}

/**
 * E-mail, phone and social media as one row of round icons. Each names what it opens (the
 * address or number, the network) for screen readers and as a tooltip.
 */
export function ContactLinks({
  entries,
  className = '',
}: {
  entries: Entry[];
  className?: string;
}) {
  if (entries.length === 0) return null;
  return (
    <ul
      data-field="social_links"
      className={`site:flex site:flex-wrap site:gap-3${className ? ` ${className}` : ''}`}
    >
      {entries.map(({ key, field, href, label, Icon }) => (
        <li key={key}>
          <a
            href={href ?? undefined}
            aria-label={label}
            title={label}
            data-field={field}
            className={href ? FILLED : EMPTY}
          >
            <Icon aria-hidden className="site:size-5" />
          </a>
        </li>
      ))}
    </ul>
  );
}
