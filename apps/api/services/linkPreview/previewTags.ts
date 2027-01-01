/**
 * Writes a shared item's title, description and image into the web app's
 * index.html. The tags are matched as plain text, so the coupling to
 * apps/web/index.html is pinned by previewTags.vitest.ts — a reformatted meta
 * tag there would otherwise silently bring back the generic card.
 */

export interface LinkPreview {
  title: string;
  description: string;
  /** Absolute URL of an image anyone can fetch without a session, or null. */
  imageUrl: string | null;
}

const DESCRIPTION_MAX = 200;

export function escapeAttribute(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function previewDescription(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > DESCRIPTION_MAX ? `${flat.slice(0, DESCRIPTION_MAX - 1).trimEnd()}…` : flat;
}

function setMeta(html: string, key: string, value: string): string {
  const tag = new RegExp(`(<meta\\s+(?:property|name)="${key}"\\s+content=")[^"]*(")`);
  return html.replace(tag, (_match, head: string, tail: string) => `${head}${value}${tail}`);
}

function dropMeta(html: string, key: string): string {
  return html.replace(
    new RegExp(`\\s*<meta\\s+(?:property|name)="${key}"\\s+content="[^"]*"\\s*/>`),
    ''
  );
}

export function applyLinkPreview(html: string, preview: LinkPreview): string {
  const title = escapeAttribute(preview.title);
  const description = escapeAttribute(previewDescription(preview.description));

  let out = html.replace(/<title>[^<]*<\/title>/, `<title>${title} – Grünerator</title>`);
  for (const key of ['og:title', 'twitter:title', 'og:image:alt']) out = setMeta(out, key, title);
  for (const key of ['description', 'og:description', 'twitter:description'])
    out = setMeta(out, key, description);

  if (preview.imageUrl) {
    const image = escapeAttribute(preview.imageUrl);
    for (const key of ['og:image', 'twitter:image']) out = setMeta(out, key, image);
    // The stated size belongs to the default image.
    for (const key of ['og:image:width', 'og:image:height']) out = dropMeta(out, key);
  }
  return out;
}
