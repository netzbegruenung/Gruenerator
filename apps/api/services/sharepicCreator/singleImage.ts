import { stripInlineMarks, type SharepicSpec } from '@gruenerator/contracts';

/** The longest line sets the type size of all: past this it no longer carries a photo. */
const HEADLINE_LINE_MAX = 17;
/** More than two lines under the headline push it up and make it smaller. */
const TEXT_MAX = 85;

const plain = (text: string) => stripInlineMarks(text).replace(/\s+/g, ' ').trim();

/**
 * A single image whose headline is too long to be large on its photo, as a
 * repair note, or null. `SINGLE_IMAGE_TEXT` asks for this; every second draft
 * still missed it (22.12.2026). Lines the order dictates stay as they are.
 */
export function quietHeadlineProblem(spec: SharepicSpec, order: string): string | null {
  const [slide, ...more] = spec.slides;
  if (!slide || more.length || slide.background.kind !== 'foto') return null;
  const headline = slide.items.find((i) => i.type === 'headline');
  if (!headline) return null;
  const given = plain(order).toLowerCase();
  const problems: string[] = [];
  const long = headline.lines.map(plain).filter((line) => line.length > HEADLINE_LINE_MAX);
  if (long.length && !given.includes(plain(headline.lines.join(' ')).toLowerCase())) {
    problems.push(
      `Die Überschrift wird zu klein: ${long.map((l) => `"${l}"`).join(', ')} – höchstens 14 Zeichen je Zeile, kürze oder brich um.`
    );
  }
  const text = slide.items
    .flatMap((i) => (i.type === 'text' || i.type === 'absatz' ? [plain(i.text)] : []))
    .join(' ');
  if (text.length > TEXT_MAX && !given.includes(text.toLowerCase())) {
    problems.push(
      `Der Text unter der Überschrift ist zu lang (${text.length} Zeichen) – ein Satz mit höchstens 70 Zeichen, ohne zu wiederholen, was die Überschrift sagt.`
    );
  }
  return problems.join(' ') || null;
}
