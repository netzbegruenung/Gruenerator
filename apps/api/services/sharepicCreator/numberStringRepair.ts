const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const INDEX = /^\d+$/;
/**
 * A plain figure: an integer, a decimal comma, or a decimal point with other than
 * three digits after it. "3.370" stays: in German it is 3370, as JSON 3.37.
 */
const FIGURE = /^-?\d+(?:,\d+|\.(?!\d{3}$)\d+)?$/;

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
  const read = (value: unknown, path: string, pattern: RegExp): unknown => {
    if (typeof value !== 'string') return value;
    const text = value.trim();
    if (!pattern.test(text)) return value;
    repairs.push(path);
    return Number(text.replace(',', '.'));
  };
  const readEach = (list: unknown, path: string, key: string): unknown =>
    Array.isArray(list)
      ? list.map((entry: unknown, i) =>
          isRecord(entry) && key in entry
            ? { ...entry, [key]: read(entry[key], `${path}.${i}.${key}`, FIGURE) }
            : entry
        )
      : list;

  const slides = input.slides.map((slide: unknown, s) => {
    if (!isRecord(slide) || !Array.isArray(slide.items)) return slide;
    const items = slide.items.map((item: unknown, i) => {
      if (!isRecord(item)) return item;
      const at = `slides.${s}.items.${i}`;
      if (item.type === 'headline' && 'akzent' in item) {
        const akzent = Array.isArray(item.akzent)
          ? item.akzent.map((a: unknown, k) => read(a, `${at}.akzent.${k}`, INDEX))
          : read(item.akzent, `${at}.akzent`, INDEX);
        return { ...item, akzent };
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
