/**
 * Abschnitte eines Landesverbands-Rezepts, die der Landesverband selbst pflegt.
 *
 * Das Rezept im internen Repo ist das Gerüst: Arbeitsweise, Quellenprüfung,
 * `{{base:…}}` und die `{{lv:…}}`-Platzhalter bleiben fest. Was der Verband
 * besitzt (Aufbau, Sprache, Themen), steht zwischen Marken, und der Text
 * darin ist die Grünerator-Vorlage:
 *
 *   {{lv:abschnitt sprache "Sprache und Ton"}}
 *   … Vorlage …
 *   {{/lv:abschnitt}}
 *
 * Hat der Verband den Abschnitt überschrieben, steht sein Text an der Stelle;
 * sonst die Vorlage. Wer die Vorlage später ändert, sieht am `baseHash`, dass
 * ein überschriebener Abschnitt auf einer älteren Vorlage beruht.
 */
import { createHash } from 'node:crypto';

export interface RecipeSection {
  key: string;
  title: string;
  /** Die Vorlage aus dem internen Repo, ohne Marken. */
  defaultText: string;
}

const SECTION_RE =
  /\{\{lv:abschnitt ([a-z0-9-]+) "([^"\n]+)"\}\}\n?([\s\S]*?)\n?\{\{\/lv:abschnitt\}\}/g;

/** Was nach dem Ersetzen noch nach einer Marke aussieht: unvollständig oder
 * verschachtelt. Es darf das Modell nie erreichen. */
const STRAY_MARKER_RE = /\{\{\/?lv:abschnitt[^}]*\}\}\n?/g;

export function parseRecipeSections(body: string): RecipeSection[] {
  const seen = new Set<string>();
  const out: RecipeSection[] = [];
  for (const match of body.matchAll(SECTION_RE)) {
    const [, key, title, text] = match;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ key, title, defaultText: text.trim() });
  }
  return out;
}

/**
 * Setzt jeden Abschnitt über `render` ein. Ein doppelter Schlüssel bekommt
 * beim zweiten Auftreten die Vorlage — `parseRecipeSections` bietet ihn nur
 * einmal zum Bearbeiten an.
 */
export function renderRecipeSections(
  body: string,
  render: (section: RecipeSection) => string
): string {
  const seen = new Set<string>();
  return body
    .replace(SECTION_RE, (_match, key: string, title: string, text: string) => {
      const section = { key, title, defaultText: text.trim() };
      if (seen.has(key)) return section.defaultText;
      seen.add(key);
      return render(section);
    })
    .replace(STRAY_MARKER_RE, '');
}

/** Das Rezept, wie es ohne Landesverband aussieht: jede Vorlage an ihrer Stelle. */
export function stripRecipeSectionMarkers(body: string): string {
  return renderRecipeSections(body, (section) => section.defaultText);
}

/** Fingerabdruck einer Vorlage — gespeichert mit jeder Überschreibung. */
export function sectionBaseHash(defaultText: string): string {
  return createHash('sha256').update(defaultText.trim()).digest('hex').slice(0, 16);
}
