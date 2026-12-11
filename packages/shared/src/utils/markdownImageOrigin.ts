/**
 * Origin check for images inside model-written Markdown.
 *
 * Assistant text may be shaped by untrusted material (web results, uploaded
 * documents, tool output). A Markdown image makes the client issue a GET as soon
 * as it renders, so the image URL is an outbound channel. Renderers therefore
 * load an image only from an origin the app itself serves from; everything
 * else is shown as its alt text. Links stay as they are: they need a click.
 */

// A reference is relative only when it names no scheme at all. Resolving it
// against a stand-in base is not enough: the URL parser reads `http:/host` or
// `http:host` as relative whenever the base has the same scheme, while a browser
// on an https page resolves the same string to the foreign http host.
const SCHEME_RE = /^[a-z][a-z0-9+.-]*:/i;

// Raster formats only; an SVG data URL can carry script and nested references.
const DATA_IMAGE_RE = /^data:image\/(?:png|jpe?g|gif|webp|avif);base64,[a-z0-9+/=\s]*$/i;

function matchesOrigin(value: string, allowedOrigins: readonly string[]): boolean {
  let parsed: URL;
  try {
    // `https:` as base gives protocol-relative `//host/x` the scheme the page
    // would use, so it is judged against the allowlist like any absolute URL.
    parsed = new URL(value, 'https://relative.invalid');
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
  return allowedOrigins.includes(parsed.origin);
}

export function isAllowedMarkdownImageSrc(
  src: string | null | undefined,
  allowedOrigins: readonly string[]
): boolean {
  if (typeof src !== 'string') return false;
  const value = src.trim();
  if (!value) return false;
  // Browsers strip tab/newline inside URLs and read `\` as `/`, so `/\host`
  // would turn into `//host`. Refuse such shapes outright.
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\\]/.test(value)) return false;
  if (DATA_IMAGE_RE.test(value)) return true;
  if (value.startsWith('//')) return matchesOrigin(value, allowedOrigins);
  if (!SCHEME_RE.test(value)) return true;
  return matchesOrigin(value, allowedOrigins);
}
