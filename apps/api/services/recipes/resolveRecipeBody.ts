/**
 * Der EINE Ort, an dem ein Rezept-Rumpf nachgeschlagen wird.
 *
 * Bis hierher taten das drei Stellen getrennt — der Einzeldurchlauf in
 * `respondNode`, der Loop über `recipeCatalog.resolveRecipe` und der
 * Social-Knoten — und sie sind dabei dreimal auseinandergelaufen:
 *   - #2930: der Einzelpfad faltete `presse-hessen-partei` auf `presse`, der
 *     Loop-Pfad nicht. EIN angelernter Presse-Stil schaltete damit die Vorgaben
 *     von zwanzig Landesverbands-Rezepten ab.
 *   - #2937: das Preset `antrag` hatte kein Systemrezept, stand darum in keinem
 *     Katalog und war auf keinem Pfad erreichbar (bis das Rezept `@antrag` kam).
 *   - #2939: der Einzelpfad wies den Titel der Textform aus („Pressemitteilungen"),
 *     während das Modell den Rezepttext „PM Hessen (Partei)" vor sich hatte.
 *
 * Deshalb entscheidet diese Funktion alles, was an der Auswahl hängt, und die
 * Aufrufstellen lesen es nur noch ab:
 *
 *   - `replacesSystem` — der angelernte Stil ERSETZT den Rumpf des Systemrezepts,
 *     bleibt aber unter dessen Überschrift („## AKTIVE PLATTFORM: PM Hessen"),
 *     weil der Stil das Rezept nicht austauscht, sondern ausfüllt. Nur eine freie
 *     Mention ohne Systemrezept läuft unter ihrem eigenen Namen
 *     („## AKTIVE TEXTFORM: …").
 *   - `untrusted` — Nutzertext, der einen Systemprompt erreicht, ohne dass die
 *     Person ihn in DIESEM Turn getippt hat, ist eingefasst (`embedUntrusted`).
 *     Der Aufrufer muss ihn deshalb in seinem `hasUntrusted` mitzählen, damit
 *     die Regelhierarchie im Prompt landet. Der mitgelieferte Systemrumpf ist
 *     eine eigene Anweisung und wird NIE eingefasst.
 *
 * Der Rumpf geht ausschliesslich in den Systemprompt: er wird weder geloggt
 * noch gespeichert, und er ist kein Werkzeug-Ergebnis.
 */
import { type TextFormKind, type VisualBlockKind } from '@gruenerator/contracts';
import { hasSystemRecipe, lvIdForAgentIdentifier } from '@gruenerator/shared/agents';

import { embedUntrusted } from '../../routes/chat/services/untrustedContent.js';
import { createLogger } from '../../utils/logger.js';
import {
  appendLandesverbandNote,
  getProfileLandesverbandId,
  loadLandesverbandRecipeLayer,
  type LandesverbandRecipeLayer,
  substituteLandesverbandRefs,
} from '../landesverband/landesverbandContent.js';
import { CODE_RECIPE_BODIES } from '../skills/codeRecipes.js';
import { getInternalSkillPrompt } from '../skills/internalPrompts.js';
import { PRODUCT_SKILLS } from '../skills/productSkills.js';
import { normalizeTextFormMention } from '../user/textFormKind.js';
import {
  getTextFormForInjection,
  getTextFormForInjectionById,
  type TextFormInjection,
} from '../user/textFormRepository.js';
import { type TextFormAccess } from '../user/textFormVisibility.js';

const log = createLogger('resolveRecipeBody');

export interface ResolvedRecipeBody {
  /** Die Zeile aus `user_text_forms`, oder `null` für einen Systemrumpf. */
  id: string | null;
  /**
   * Die kanonische Mention, unter der das Rezept läuft — bei einer Textform die
   * der ZEILE, nicht die der Anfrage. Immer gesetzt.
   */
  mention: string;
  title: string;
  body: string;
  source: 'user' | 'system';
  /** Siehe Kopfkommentar: steuert die Überschrift der Aufrufstelle. */
  replacesSystem: boolean;
  /**
   * Siehe Kopfkommentar: der Aufrufer zählt das in `hasUntrusted` mit. `body`
   * ist bereits eingefasst — NICHT erneut mit `embedUntrusted` umhüllen, das
   * ist nicht idempotent.
   */
  untrusted: boolean;
  kind: TextFormKind | null;
  access: TextFormAccess | null;
}

/**
 * Entschieden wird an der ZEILE, nicht an der Mention der Anfrage: ein per id
 * gepinntes Rezept gilt auch dann unter seinem eigenen Namen, wenn im Composer
 * gerade eine andere Mention steht (#2939).
 */
function fromUserForm(
  form: TextFormInjection,
  layer: LandesverbandRecipeLayer | null
): ResolvedRecipeBody {
  const skill = PRODUCT_SKILLS.find((s) => s.mention === form.mention);
  // Eine persönliche Fassung kann die `{{lv:…}}`-Platzhalter aus dem
  // Systemrumpf mitgenommen haben; sie steht ganz im Zaun, also hier ohne
  // eigenen Zaun einsetzen.
  const styleBlock = substituteLandesverbandRefs(form.styleBlock, layer, { fenced: false }).text;
  const withNote = appendLandesverbandNote(embedUntrusted('nutzer_anweisung', styleBlock), layer);
  return {
    id: form.id,
    mention: form.mention,
    // Gibt es ein Systemrezept, trägt die Überschrift dessen Titel — der Stil
    // ersetzt den Rezepttext, nicht das Rezept (#2939).
    title: skill?.title ?? form.title,
    body: withNote.body,
    source: 'user',
    replacesSystem: hasSystemRecipe(form.mention),
    untrusted: true,
    kind: form.kind,
    access: form.access,
  };
}

/**
 * Die Landesverbands-Ebene zum Rezept (Zitatgeber*innen, Lage, Vorgaben):
 * der Verband, dem das Rezept gehört, sonst der der Person. Ein Ausfall hier
 * kippt den Turn nicht — das Rezept läuft dann ohne die Ebene, und die
 * Platzhalter bekommen ihren „nicht hinterlegt"-Text.
 */
async function landesverbandLayerFor(
  mention: string,
  userId: string | null
): Promise<LandesverbandRecipeLayer | null> {
  try {
    const skill = PRODUCT_SKILLS.find((s) => s.mention === mention);
    const recipeLv = skill ? lvIdForAgentIdentifier(skill.identifier) : null;
    const lvId = recipeLv ?? (userId ? await getProfileLandesverbandId(userId) : null);
    if (!lvId) return null;
    return await loadLandesverbandRecipeLayer(lvId, mention, userId);
  } catch (error) {
    log.warn(`[Rezept] LV-Ebene nicht geladen mention=${mention}: ${(error as Error).message}`);
    return null;
  }
}

/**
 * Rezept-Rumpf für Prompt-Bau. Reihenfolge:
 *
 * 1. `recipeId` (die gepinnte Zeile eines Agenten oder einer Auswahl im
 *    Composer) — eine Umbenennung der Mention tauscht das Rezept damit nicht
 *    still unter der Konfiguration aus.
 * 2. Der angelernte Stil zur Mention.
 * 3. Der mitgelieferte Rezepttext — zuerst ein Code-Rezept (`CODE_RECIPE_BODIES`,
 *    öffentliche Produktmechanik), dann der interne Rezepttext.
 *
 * Eine id, die die Person nicht (mehr) sehen darf, fällt auf 2./3. zurück statt
 * den Turn zu kippen: eine zurückgezogene Freigabe ist ein erwarteter Zustand,
 * kein Fehler.
 *
 * `null` heisst „es gibt keinen Rumpf" — namentlich, wenn `INTERN_CONTENT_DIR`
 * nie ausgerollt wurde. Im Einzeldurchlauf degradiert das still auf die
 * Basisrolle; als Werkzeug-Ergebnis MUSS der Aufrufer das als Fehlschlag
 * ausweisen, sonst meldet das Modell „Rezept geladen" und schreibt generisch.
 */
export async function resolveRecipeBody(params: {
  mention: string | null;
  recipeId?: string | null;
  userId: string | null;
  /** Die Bausteinarten, die der Client zeichnet — nur für Code-Rezepte. */
  visualBlocks?: readonly VisualBlockKind[];
}): Promise<ResolvedRecipeBody | null> {
  const { userId } = params;
  // Dieselbe Normalisierung wie `isRecipeUsableForAgent`: ein getipptes
  // „@Presse" und ein gespeichertes „presse" müssen dieselbe Zeile treffen.
  // `normalizeTextFormMention` ist die Obermenge von `canonicalSkillMention`
  // (streift @ und /, trimmt, kleinschreibt) — eine zurückgezogene Mention
  // landet weiterhin auf ihrer Nachfolgerin.
  const mention = params.mention ? normalizeTextFormMention(params.mention) : null;
  const recipeId = params.recipeId ?? null;

  if (recipeId && userId) {
    const form = await getTextFormForInjectionById(recipeId, userId);
    if (form) return fromUserForm(form, await landesverbandLayerFor(form.mention, userId));
    log.debug(
      `[Rezept] gepinnte id nicht sichtbar, faellt auf Mention zurueck id=${recipeId} mention=${mention ?? '-'}`
    );
  }

  if (userId && mention) {
    const form = await getTextFormForInjection(userId, mention);
    if (form) return fromUserForm(form, await landesverbandLayerFor(form.mention, userId));
  }

  const skill = mention ? PRODUCT_SKILLS.find((s) => s.mention === mention) : undefined;
  if (!skill) return null;
  const codeBody = CODE_RECIPE_BODIES[skill.mention];
  const internal = codeBody
    ? codeBody({ kinds: params.visualBlocks ?? [] })
    : getInternalSkillPrompt(skill.mention);
  if (!internal) return null;

  const layer = await landesverbandLayerFor(skill.mention, userId);
  const substituted = substituteLandesverbandRefs(internal, layer, { fenced: true });
  const withNote = appendLandesverbandNote(substituted.text, layer);

  return {
    id: null,
    mention: skill.mention,
    title: skill.title,
    body: withNote.body,
    source: 'system',
    replacesSystem: false,
    // Der Systemrumpf selbst ist nie eingefasst; was der Landesverband
    // beisteuert, schon — und dann muss die Regelhierarchie in den Prompt.
    untrusted: substituted.untrusted || withNote.untrusted,
    kind: null,
    access: null,
  };
}
