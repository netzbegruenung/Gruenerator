/**
 * The widget's fonts, loaded as bytes instead of through `@font-face`.
 *
 * The sandbox of an MCP host sets its own CSP, and claude.ai's allows fonts only
 * from the sandbox itself (`font-src 'self' data:`, read off its proxy on
 * 10.12.2026) — the `resourceDomains` the widget declares do not reach it.
 * A stylesheet face pointing at the web origin therefore never loads, and the
 * canvas draws every brand line in the browser's serif. `fetch` is governed by
 * `connect-src`, which the declared `connectDomains` do open, and a `FontFace`
 * built from an ArrayBuffer is not a font request at all.
 *
 * The URLs resolve against the app origin the caller passes, not against
 * `document.baseURI`, which claude.ai leaves on the sandbox host (see `appBase.ts`).
 */

export interface FontFaceSource {
  family: string;
  url: string;
  weight: string;
  style: string;
  /** Several files of one family and weight split the characters between them. */
  unicodeRange: string;
}

/** A face that takes longer is left out, like one that fails: the draw waits for the fonts. */
const FONT_FETCH_TIMEOUT_MS = 10_000;

const FACE_BLOCK = /@font-face\s*\{([^}]*)\}/g;

function descriptor(block: string, name: string): string | null {
  const match = new RegExp(`${name}\\s*:\\s*([^;]+);?`).exec(block);
  return match ? match[1]!.trim() : null;
}

/** The faces of a stylesheet: family, first source URL, weight and style. */
export function parseFontFaces(css: string): FontFaceSource[] {
  const faces: FontFaceSource[] = [];
  for (const [, block] of css.matchAll(FACE_BLOCK)) {
    const family = descriptor(block!, 'font-family')?.replace(/^['"]|['"]$/g, '');
    const url = /url\(\s*['"]?([^'")]+)['"]?\s*\)/.exec(block!)?.[1];
    if (!family || !url) continue;
    faces.push({
      family,
      url,
      weight: descriptor(block!, 'font-weight') ?? 'normal',
      style: descriptor(block!, 'font-style') ?? 'normal',
      unicodeRange: descriptor(block!, 'unicode-range') ?? 'U+0-10FFFF',
    });
  }
  return faces;
}

/**
 * Fetches every face (URLs resolve against `appOrigin`, the web origin) and
 * adds it to `document.fonts`. A face that fails or exceeds
 * `FONT_FETCH_TIMEOUT_MS` is left out: the canvas
 * then falls back for that family, as it would on a slow line.
 */
export async function loadFontFaces(css: string, appOrigin: string): Promise<void> {
  await Promise.all(
    parseFontFaces(css).map(async (face) => {
      try {
        const res = await fetch(new URL(face.url, appOrigin), {
          signal: AbortSignal.timeout(FONT_FETCH_TIMEOUT_MS),
        });
        if (!res.ok) throw new Error(`${res.status}`);
        const loaded = await new FontFace(face.family, await res.arrayBuffer(), {
          weight: face.weight,
          style: face.style,
          unicodeRange: face.unicodeRange,
        }).load();
        document.fonts.add(loaded);
      } catch (err) {
        console.warn('[gruenerator] font not loaded', face.family, face.url, err);
      }
    })
  );
}
