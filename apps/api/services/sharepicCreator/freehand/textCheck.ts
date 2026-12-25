/**
 * Only the given texts may stand on the image, and all of them. Checked on the
 * text the browser actually drew, not on the source.
 *
 * Both sides are reduced to their letters and digits, so line breaks, casing,
 * quotation marks and a list split over several elements do not count as a
 * change. Separators between digits stay („1.5“ is not „15“), and so do a minus,
 * `?` and `!`, which change what a text says.
 */
const SEPARATOR = '\uE001';

export function skeleton(text: string): string {
  return (
    text
      .normalize('NFC')
      .toLocaleUpperCase('de')
      .replace(/\u00ad/g, '')
      .replace(/(?<=\d)\s*[–—−-]\s*(?=\d)/g, '\uE002-')
      .replace(/(?<![\p{L}\d\uE002])[–—−-](?=\d)/gu, '\uE002-')
      // Letters, digits, ? ! % § & and currency; inside a number also . , : and /,
      // even where a line breaks after them.
      .replace(/(?<=\d)([.,:/])\s*(?=\d)/g, '\uE002$1')
      .replace(/(?<!\uE002)[^\p{L}\p{N}\p{Sc}%‰§&+°?!\uE002]/gu, '')
      .replace(/\uE002/g, '')
  );
}

export interface TextViolations {
  /** Given texts that do not appear. */
  missing: string[];
  /** Drawn pieces that belong to no given text. */
  extra: string[];
}

/** Emojis, arrows, check marks: drawn as decoration, never as part of a given text. */
const symbols = (texts: readonly string[]) =>
  texts.join('\n').match(/[\p{Extended_Pictographic}\p{Regional_Indicator}\p{So}\p{Sm}]/gu) ?? [];

/** `drawn` are the visible text nodes of one slide, in document order. */
export function checkTexts(expected: readonly string[], drawn: readonly string[]): TextViolations {
  let rest = skeleton(drawn.join('\n'));
  const missing: string[] = [];
  // Longest first, so a short text is not found inside a longer one.
  const wanted = expected
    .map((text) => ({ text, bare: skeleton(text) }))
    .filter((t) => t.bare)
    .sort((a, b) => b.bare.length - a.bare.length);
  for (const { text, bare } of wanted) {
    const at = rest.indexOf(bare);
    if (at < 0) missing.push(text);
    else rest = `${rest.slice(0, at)}${SEPARATOR}${rest.slice(at + bare.length)}`;
  }
  const given = new Set(symbols(expected));
  const foreign = symbols(drawn).filter((s) => !given.has(s) && !/[+°−]/.test(s));
  return {
    missing,
    extra: [
      // „24.12.“ above „19 Uhr“: the dot between two texts belongs to neither.
      ...rest.split(SEPARATOR).filter((piece) => /[^.,:/]/.test(piece)),
      ...new Set(foreign),
    ],
  };
}

export function textNotes({ missing, extra }: TextViolations): string[] {
  return [
    ...missing.map(
      (t) =>
        `Dieser Text fehlt oder ist nicht wörtlich und zusammenhängend: „${t}“ (im HTML in dieser Reihenfolge, nicht auf verschiedene Spalten verteilt)`
    ),
    ...(extra.length
      ? [
          `Text, der nicht vorgegeben ist oder doppelt vorkommt, muss weg: ${extra
            .slice(0, 6)
            .map((e) => `„${e.slice(0, 60)}“`)
            .join(', ')}`,
        ]
      : []),
  ];
}
