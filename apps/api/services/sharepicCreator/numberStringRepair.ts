const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const INDEX = /^\d+$/;
/**
 * A plain figure: an integer, a decimal comma, or a decimal point with other than
 * three digits after it. "3.370" stays: in German it is 3370, as JSON 3.37.
 */
const FIGURE = /^-?\d+(?:,\d+|\.(?!\d{3}$)\d+)?$/;

/** Reads a quoted number and notes its path; anything `pattern` does not match stays. */
function readNumber(value: unknown, path: string, pattern: RegExp, repairs: string[]): unknown {
  if (typeof value !== 'string') return value;
  const text = value.trim();
  if (!pattern.test(text)) return value;
  repairs.push(path);
  return Number(text.replace(',', '.'));
}

/** An accent is one line index or a list of them. */
const readAkzent = (akzent: unknown, path: string, repairs: string[]): unknown =>
  Array.isArray(akzent)
    ? akzent.map((a: unknown, k) => readNumber(a, `${path}.${k}`, INDEX, repairs))
    : readNumber(akzent, path, INDEX, repairs);

/**
 * The model quotes a number the tool schema types as one: `"akzent": "1"`,
 * `"wert": "14,1"` (live 18.12.2026 on Cortecs, #6720). The validation error only
 * says "Invalid input", so every repair turn sent the same string back and the
 * draft failed after a model switch, 30–60 s later. A quoted plain figure means
 * that figure: it is read here, on the raw model JSON before the schema, for the
 * fields that take a number. Anything else stays for validation to reject.
 */
export function repairNumberStrings(input: unknown): { input: unknown; repairs: string[] } {
  if (!isRecord(input) || !Array.isArray(input.slides)) return { input, repairs: [] };
  const repairs: string[] = [];
  const readEach = (list: unknown, path: string, key: string): unknown =>
    Array.isArray(list)
      ? list.map((entry: unknown, i) =>
          isRecord(entry) && key in entry
            ? { ...entry, [key]: readNumber(entry[key], `${path}.${i}.${key}`, FIGURE, repairs) }
            : entry
        )
      : list;

  const slides = input.slides.map((slide: unknown, s) => {
    if (!isRecord(slide) || !Array.isArray(slide.items)) return slide;
    const items = slide.items.map((item: unknown, i) => {
      if (!isRecord(item)) return item;
      const at = `slides.${s}.items.${i}`;
      if (item.type === 'headline' && 'akzent' in item) {
        return { ...item, akzent: readAkzent(item.akzent, `${at}.akzent`, repairs) };
      }
      if (item.type === 'diagramm') {
        return { ...item, werte: readEach(item.werte, `${at}.werte`, 'wert') };
      }
      if (item.type === 'infografik') {
        const withWert = readEach(item.punkte, `${at}.punkte`, 'wert');
        return { ...item, punkte: readEach(withWert, `${at}.punkte`, 'von') };
      }
      return item;
    });
    return { ...slide, items };
  });
  return repairs.length ? { input: { ...input, slides }, repairs } : { input, repairs };
}

/** Reads "true"/"false" for the given fields; anything else stays, `Boolean("false")` would be true. */
function readFlags(
  record: Record<string, unknown>,
  keys: readonly string[],
  path: string,
  repairs: string[]
): Record<string, unknown> {
  const read = { ...record };
  for (const key of keys) {
    if (read[key] !== 'true' && read[key] !== 'false') continue;
    read[key] = read[key] === 'true';
    repairs.push(`${path}${key}`);
  }
  return read;
}

/**
 * The same quoting for the spec's switches: `"betont": "true"` came back in all
 * three attempts and cost the whole draft (live 22.12.2026, #6875).
 */
export function repairBooleanStrings(input: unknown): { input: unknown; repairs: string[] } {
  if (!isRecord(input) || !Array.isArray(input.slides)) return { input, repairs: [] };
  const repairs: string[] = [];
  const slides = input.slides.map((slide: unknown, s) => {
    if (!isRecord(slide)) return slide;
    const read = readFlags(slide, ['logo', 'zeilenboxen', 'blume'], `slides.${s}.`, repairs);
    if (!Array.isArray(slide.items)) return read;
    const items = slide.items.map((item: unknown, i) =>
      isRecord(item) && item.type === 'absatz'
        ? readFlags(item, ['betont', 'klein'], `slides.${s}.items.${i}.`, repairs)
        : item
    );
    return { ...read, items };
  });
  const spec = readFlags({ ...input, slides }, ['pfeil'], '', repairs);
  return repairs.length ? { input: spec, repairs } : { input, repairs };
}

/**
 * The same quoting in the review's patch (live 22.12.2026 on Cortecs, #6872):
 * `"slide": "0"` cost the whole correction. A patch op holds indices only.
 */
export function repairPatchNumbers(input: unknown): { input: unknown; repairs: string[] } {
  if (!isRecord(input) || !Array.isArray(input.patch)) return { input, repairs: [] };
  const repairs: string[] = [];
  const patch = input.patch.map((op: unknown, i) => {
    if (!isRecord(op)) return op;
    const read = { ...op };
    for (const key of ['slide', 'item']) {
      if (key in op) read[key] = readNumber(op[key], `patch.${i}.${key}`, INDEX, repairs);
    }
    if ('akzent' in op) read.akzent = readAkzent(op.akzent, `patch.${i}.akzent`, repairs);
    return read;
  });
  return repairs.length ? { input: { ...input, patch }, repairs } : { input, repairs };
}
