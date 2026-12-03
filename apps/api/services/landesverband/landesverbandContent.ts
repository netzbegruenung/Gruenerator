/**
 * Was LV-Admins im Einstellungsreiter ihres Landesverbands pflegen, und wie es
 * in die Rezepte kommt.
 *
 * Fünf Bausteine:
 *   - Zitatgeber*innen (`landesverband_spokespeople`) → `{{lv:zitatgeber}}`
 *   - Lage im Land (Spalten auf `landesverbaende`) → `{{lv:lage}}`
 *   - Abschnitte eigener Rezepte (`landesverband_recipe_sections`) → ersetzen
 *     die Vorlage zwischen `{{lv:abschnitt …}}`-Marken (`recipeSections.ts`)
 *   - Vorgaben je Rezept (`landesverband_recipe_notes`) → an den Rumpf gehängt
 *   - LV-weit geteilte Rezepte (`landesverband_recipe_shares`) → Sichtbarkeit
 *     über `GROUP_SHARE_EXISTS` in `textFormRepository.ts`
 *
 * Welcher Landesverband für ein Rezept gilt: der, dem das Rezept gehört
 * (`lvIdForAgentIdentifier`), sonst der der Person (`profiles.landesverband_id`).
 * Ein Hessen-Rezept zitiert also Hessen, egal wer es benutzt; ein allgemeines
 * Rezept trägt die Vorgaben des eigenen Verbands.
 *
 * Alles hier ist Text Dritter und erreicht den Prompt nur eingefasst
 * (`embedUntrusted('lv_anweisung', …)`).
 */
import { type LandesverbandAudience, type TextFormKind } from '@gruenerator/contracts';
import { and, asc, eq } from 'drizzle-orm';

import {
  landesverbaende,
  landesverbandRecipeNotes,
  landesverbandRecipeSectionHistory,
  landesverbandRecipeSections,
  landesverbandRecipeShares,
  landesverbandSpokespeople,
} from '../../database/schema/index.js';
import { getDrizzleInstance } from '../../database/services/DrizzleService.js';
import { getPostgresInstance } from '../../database/services/PostgresService.js';
import { embedUntrusted } from '../../routes/chat/services/untrustedContent.js';
import { isShareableTextForm } from '../user/textFormVisibility.js';

import { renderRecipeSections } from './recipeSections.js';

export interface LandesverbandSituation {
  headOfGovernment: string | null;
  coalition: string | null;
  inStateParliament: boolean | null;
}

export interface LandesverbandSpokespersonInput {
  name: string;
  roleTitle: string;
  note: string | null;
}

export interface LandesverbandSpokespersonEntry extends LandesverbandSpokespersonInput {
  id: string;
}

// ─── Lage im Land ───────────────────────────────────────────────────────────

export async function getLandesverbandSituation(
  landesverbandId: string
): Promise<LandesverbandSituation | null> {
  const db = getDrizzleInstance();
  const [row] = await db
    .select({
      headOfGovernment: landesverbaende.head_of_government,
      coalition: landesverbaende.coalition,
      inStateParliament: landesverbaende.in_state_parliament,
    })
    .from(landesverbaende)
    .where(eq(landesverbaende.id, landesverbandId));
  return row ?? null;
}

export async function updateLandesverbandSituation(
  landesverbandId: string,
  situation: LandesverbandSituation
): Promise<void> {
  const db = getDrizzleInstance();
  await db
    .update(landesverbaende)
    .set({
      head_of_government: situation.headOfGovernment,
      coalition: situation.coalition,
      in_state_parliament: situation.inStateParliament,
      updated_at: new Date(),
    })
    .where(eq(landesverbaende.id, landesverbandId));
}

// ─── Zitatgeber*innen ───────────────────────────────────────────────────────

export async function listLandesverbandSpokespeople(
  landesverbandId: string
): Promise<LandesverbandSpokespersonEntry[]> {
  const db = getDrizzleInstance();
  const rows = await db
    .select()
    .from(landesverbandSpokespeople)
    .where(eq(landesverbandSpokespeople.landesverband_id, landesverbandId))
    .orderBy(asc(landesverbandSpokespeople.position), asc(landesverbandSpokespeople.created_at));
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    roleTitle: row.role_title,
    note: row.note,
  }));
}

/** Ersetzt die ganze Liste in der gegebenen Reihenfolge — die Liste ist kurz,
 * und so gibt es keinen Zwischenstand, in dem ein Rezept die halbe Liste zitiert. */
export async function replaceLandesverbandSpokespeople(
  landesverbandId: string,
  people: readonly LandesverbandSpokespersonInput[],
  updatedBy: string
): Promise<void> {
  const db = getDrizzleInstance();
  await db.transaction(async (tx) => {
    await tx
      .delete(landesverbandSpokespeople)
      .where(eq(landesverbandSpokespeople.landesverband_id, landesverbandId));
    if (people.length === 0) return;
    await tx.insert(landesverbandSpokespeople).values(
      people.map((person, position) => ({
        landesverband_id: landesverbandId,
        name: person.name,
        role_title: person.roleTitle,
        note: person.note,
        position,
        updated_by: updatedBy,
      }))
    );
  });
}

// ─── Vorgaben je Rezept ─────────────────────────────────────────────────────

export interface LandesverbandRecipeNote {
  note: string;
  audience: LandesverbandAudience;
}

export async function listLandesverbandRecipeNotes(
  landesverbandId: string
): Promise<Map<string, LandesverbandRecipeNote>> {
  const db = getDrizzleInstance();
  const rows = await db
    .select({
      mention: landesverbandRecipeNotes.skill_mention,
      note: landesverbandRecipeNotes.note,
      audience: landesverbandRecipeNotes.audience,
    })
    .from(landesverbandRecipeNotes)
    .where(eq(landesverbandRecipeNotes.landesverband_id, landesverbandId));
  return new Map(rows.map((row) => [row.mention, { note: row.note, audience: row.audience }]));
}

/** `null` oder leerer Text löscht die Vorgabe. */
export async function setLandesverbandRecipeNote(
  landesverbandId: string,
  mention: string,
  note: string | null,
  audience: LandesverbandAudience,
  updatedBy: string
): Promise<void> {
  const db = getDrizzleInstance();
  const text = note?.trim() ?? '';
  if (!text) {
    await db
      .delete(landesverbandRecipeNotes)
      .where(
        and(
          eq(landesverbandRecipeNotes.landesverband_id, landesverbandId),
          eq(landesverbandRecipeNotes.skill_mention, mention)
        )
      );
    return;
  }
  await db
    .insert(landesverbandRecipeNotes)
    .values({
      landesverband_id: landesverbandId,
      skill_mention: mention,
      note: text,
      audience,
      updated_by: updatedBy,
    })
    .onConflictDoUpdate({
      target: [landesverbandRecipeNotes.landesverband_id, landesverbandRecipeNotes.skill_mention],
      set: { note: text, audience, updated_by: updatedBy, updated_at: new Date() },
    });
}

// ─── Abschnitte eigener Rezepte ──────────────────────────────────────────────

export interface StoredRecipeSection {
  key: string;
  body: string;
  baseHash: string;
  updatedAt: string;
  updatedByName: string | null;
}

interface StoredSectionRow {
  section_key: string;
  body: string;
  base_hash: string;
  updated_at: string;
  updated_by_name: string | null;
}

export async function listLandesverbandRecipeSections(
  landesverbandId: string,
  mention: string
): Promise<StoredRecipeSection[]> {
  const rows = await getPostgresInstance().query<StoredSectionRow>(
    `SELECT s.section_key, s.body, s.base_hash, s.updated_at, p.display_name AS updated_by_name
       FROM landesverband_recipe_sections s
       LEFT JOIN profiles p ON p.id = s.updated_by
      WHERE s.landesverband_id = $1 AND s.skill_mention = $2`,
    [landesverbandId, mention]
  );
  return rows.map((row) => ({
    key: row.section_key,
    body: row.body,
    baseHash: row.base_hash,
    updatedAt: new Date(row.updated_at).toISOString(),
    updatedByName: row.updated_by_name,
  }));
}

/** Wie viele Abschnitte je Rezept der Verband überschrieben hat. */
export async function countLandesverbandRecipeSections(
  landesverbandId: string
): Promise<Map<string, number>> {
  const rows = await getPostgresInstance().query<{ skill_mention: string; n: string }>(
    `SELECT skill_mention, COUNT(*) AS n FROM landesverband_recipe_sections
      WHERE landesverband_id = $1 GROUP BY skill_mention`,
    [landesverbandId]
  );
  return new Map(rows.map((row) => [row.skill_mention, Number(row.n)]));
}

export interface RecipeSectionHistoryEntry {
  sectionKey: string;
  text: string | null;
  createdAt: string;
  byName: string | null;
}

const SECTION_HISTORY_LIMIT = 50;

export async function listLandesverbandRecipeSectionHistory(
  landesverbandId: string,
  mention: string
): Promise<RecipeSectionHistoryEntry[]> {
  const rows = await getPostgresInstance().query<{
    section_key: string;
    body: string | null;
    created_at: string;
    by_name: string | null;
  }>(
    `SELECT h.section_key, h.body, h.created_at, p.display_name AS by_name
       FROM landesverband_recipe_section_history h
       LEFT JOIN profiles p ON p.id = h.updated_by
      WHERE h.landesverband_id = $1 AND h.skill_mention = $2
      ORDER BY h.created_at DESC
      LIMIT $3`,
    [landesverbandId, mention, SECTION_HISTORY_LIMIT]
  );
  return rows.map((row) => ({
    sectionKey: row.section_key,
    text: row.body,
    createdAt: new Date(row.created_at).toISOString(),
    byName: row.by_name,
  }));
}

/**
 * Überschreibt einen Abschnitt oder setzt ihn zurück (`null`, leer, oder
 * wortgleich mit der Vorlage). Jede Änderung landet im Verlauf.
 */
export async function setLandesverbandRecipeSection(params: {
  landesverbandId: string;
  mention: string;
  sectionKey: string;
  text: string | null;
  defaultText: string;
  baseHash: string;
  updatedBy: string;
}): Promise<void> {
  const { landesverbandId, mention, sectionKey, updatedBy } = params;
  const trimmed = params.text?.trim() ?? '';
  const body = trimmed && trimmed !== params.defaultText.trim() ? trimmed : null;
  const db = getDrizzleInstance();
  await db.transaction(async (tx) => {
    const where = and(
      eq(landesverbandRecipeSections.landesverband_id, landesverbandId),
      eq(landesverbandRecipeSections.skill_mention, mention),
      eq(landesverbandRecipeSections.section_key, sectionKey)
    );
    if (body === null) {
      const deleted = await tx
        .delete(landesverbandRecipeSections)
        .where(where)
        .returning({ key: landesverbandRecipeSections.section_key });
      // Zurücksetzen, was schon die Vorlage ist, ist keine Änderung.
      if (deleted.length === 0) return;
    } else {
      await tx
        .insert(landesverbandRecipeSections)
        .values({
          landesverband_id: landesverbandId,
          skill_mention: mention,
          section_key: sectionKey,
          body,
          base_hash: params.baseHash,
          updated_by: updatedBy,
        })
        .onConflictDoUpdate({
          target: [
            landesverbandRecipeSections.landesverband_id,
            landesverbandRecipeSections.skill_mention,
            landesverbandRecipeSections.section_key,
          ],
          set: { body, base_hash: params.baseHash, updated_by: updatedBy, updated_at: new Date() },
        });
    }
    await tx.insert(landesverbandRecipeSectionHistory).values({
      landesverband_id: landesverbandId,
      skill_mention: mention,
      section_key: sectionKey,
      body,
      updated_by: updatedBy,
    });
  });
}

// ─── LV-weit geteilte Rezepte ───────────────────────────────────────────────

export interface LandesverbandRecipeShareEntry {
  textFormId: string;
  title: string;
  mention: string;
  ownerName: string | null;
  sourceGroupName: string | null;
  audience: LandesverbandAudience;
  sharedAt: string;
}

export interface LandesverbandShareCandidate {
  textFormId: string;
  title: string;
  mention: string;
  /** Projekt, aus dem das Rezept kommt; `null` = eigenes Rezept. */
  groupId: string | null;
  groupName: string | null;
  /** Ein privates Rezept würde geteilt nichts freigeben (Sichtbarkeits-SQL). */
  isPrivate: boolean;
}

interface ShareRow {
  text_form_id: string;
  title: string;
  mention: string;
  owner_name: string | null;
  source_group_name: string | null;
  audience: LandesverbandAudience;
  shared_at: string;
}

export async function listLandesverbandRecipeShares(
  landesverbandId: string
): Promise<LandesverbandRecipeShareEntry[]> {
  const rows = await getPostgresInstance().query<ShareRow>(
    `SELECT lrs.text_form_id, tf.title, tf.mention, p.display_name AS owner_name,
            g.name AS source_group_name, lrs.audience, lrs.shared_at
       FROM landesverband_recipe_shares lrs
       JOIN user_text_forms tf ON tf.id = lrs.text_form_id AND tf.deleted_at IS NULL
       LEFT JOIN profiles p ON p.id = tf.user_id
       LEFT JOIN groups g ON g.id = lrs.source_group_id AND g.deleted_at IS NULL
      WHERE lrs.landesverband_id = $1
      ORDER BY lrs.shared_at DESC`,
    [landesverbandId]
  );
  return rows.map((row) => ({
    textFormId: row.text_form_id,
    title: row.title,
    mention: row.mention,
    ownerName: row.owner_name,
    sourceGroupName: row.source_group_name,
    audience: row.audience,
    sharedAt: new Date(row.shared_at).toISOString(),
  }));
}

interface CandidateRow {
  id: string;
  title: string;
  mention: string;
  kind: string;
  share_mode: string;
  group_id: string | null;
  group_name: string | null;
}

/**
 * Was diese Person LV-weit teilen darf: eigene Rezepte und Rezepte, die in ein
 * Projekt geteilt sind, in dem sie Admin ist. Dieselbe Teilbarkeitsregel wie
 * beim Teilen in Projekte (`isShareableTextForm`): nur freie Rezepte, keine
 * persönliche Fassung eines Systemrezepts. Entfernte Rezepte fallen weg.
 */
export async function listLandesverbandShareCandidates(
  userId: string
): Promise<LandesverbandShareCandidate[]> {
  const rows = await getPostgresInstance().query<CandidateRow>(
    `SELECT tf.id, tf.title, tf.mention, tf.kind, tf.share_mode,
            NULL::uuid AS group_id, NULL::text AS group_name
       FROM user_text_forms tf
      WHERE tf.user_id = $1::uuid AND tf.deleted_at IS NULL AND tf.moderation <> 'removed'
     UNION ALL
     SELECT tf.id, tf.title, tf.mention, tf.kind, tf.share_mode, g.id AS group_id, g.name AS group_name
       FROM group_content_shares gcs
       JOIN group_memberships gm
         ON gm.group_id = gcs.group_id AND gm.user_id = $1::uuid
        AND gm.is_active = TRUE AND gm.role = 'admin'
       JOIN groups g ON g.id = gcs.group_id AND g.deleted_at IS NULL
       JOIN user_text_forms tf
         ON tf.id::text = gcs.content_id AND tf.deleted_at IS NULL AND tf.moderation <> 'removed'
      WHERE gcs.content_type = 'user_text_forms' AND tf.user_id <> $1::uuid`,
    [userId]
  );
  const seen = new Set<string>();
  const out: LandesverbandShareCandidate[] = [];
  for (const row of rows) {
    if (seen.has(row.id)) continue;
    if (!isShareableTextForm(row.kind as TextFormKind, row.mention)) continue;
    seen.add(row.id);
    out.push({
      textFormId: row.id,
      title: row.title,
      mention: row.mention,
      groupId: row.group_id,
      groupName: row.group_name,
      isPrivate: row.share_mode === 'private',
    });
  }
  return out;
}

export class LandesverbandShareForbiddenError extends Error {}

/** Teilt ein Rezept mit dem Verband — nur, was `listLandesverbandShareCandidates`
 * dieser Person anbietet, und nichts Privates. Erneutes Teilen ändert die Reichweite. */
export async function addLandesverbandRecipeShare(
  landesverbandId: string,
  textFormId: string,
  userId: string,
  audience: LandesverbandAudience
): Promise<void> {
  const candidates = await listLandesverbandShareCandidates(userId);
  const candidate = candidates.find((c) => c.textFormId === textFormId);
  if (!candidate || candidate.isPrivate) throw new LandesverbandShareForbiddenError();
  const db = getDrizzleInstance();
  await db
    .insert(landesverbandRecipeShares)
    .values({
      landesverband_id: landesverbandId,
      text_form_id: textFormId,
      shared_by: userId,
      source_group_id: candidate.groupId,
      audience,
    })
    .onConflictDoUpdate({
      target: [landesverbandRecipeShares.landesverband_id, landesverbandRecipeShares.text_form_id],
      set: { audience },
    });
}

export async function removeLandesverbandRecipeShare(
  landesverbandId: string,
  textFormId: string
): Promise<void> {
  const db = getDrizzleInstance();
  await db
    .delete(landesverbandRecipeShares)
    .where(
      and(
        eq(landesverbandRecipeShares.landesverband_id, landesverbandId),
        eq(landesverbandRecipeShares.text_form_id, textFormId)
      )
    );
}

// ─── Rezept-Ebene ───────────────────────────────────────────────────────────

export interface LandesverbandRecipeLayer {
  landesverbandName: string;
  spokespeople: readonly LandesverbandSpokespersonInput[];
  situation: LandesverbandSituation;
  note: string | null;
  /** Abschnitte, die der Verband an diesem Rezept überschrieben hat (Schlüssel → Text). */
  sections: ReadonlyMap<string, string>;
}

const ZITATGEBER_REF = '{{lv:zitatgeber}}';
const LAGE_REF = '{{lv:lage}}';

type Fence = (text: string, label: string) => string;

/** Im Systemrumpf wird LV-Text eingefasst. In einer Nutzer-Textform steht er
 * schon im Zaun der ganzen Form — ein zweiter Zaun darin wäre verschachtelt. */
const FENCED: Fence = (text, label) => embedUntrusted('lv_anweisung', text, label);
const PLAIN: Fence = (text) => text;

function spokespeopleBlock(layer: LandesverbandRecipeLayer | null, fence: Fence): string {
  if (!layer || layer.spokespeople.length === 0) {
    return 'Für diesen Landesverband sind keine Zitatgeber*innen hinterlegt. Erfinde keine Namen: setze „[Name, Funktion]" als Platzhalter.';
  }
  const lines = layer.spokespeople.map(
    (p) => `- **${p.name}** — \`${p.roleTitle}\`.${p.note ? ` ${p.note}` : ''}`
  );
  return `${fence(lines.join('\n'), layer.landesverbandName)}\n\nZitiere ausschließlich die hier genannten Personen — auch wenn Beispiele oder Suchtreffer andere (frühere) Namen zeigen.`;
}

function situationLines(layer: LandesverbandRecipeLayer | null): string[] {
  const s = layer?.situation;
  return [
    s?.headOfGovernment ? `Regierungschef*in: ${s.headOfGovernment}` : null,
    s?.coalition ? `Regierungskoalition: ${s.coalition}` : null,
    s?.inStateParliament === true
      ? 'Die Grünen sind im Landtag vertreten.'
      : s?.inStateParliament === false
        ? 'Die Grünen sind derzeit nicht im Landtag vertreten.'
        : null,
  ].filter((line): line is string => line !== null);
}

/** Der Text des Verbands ersetzt die Vorlage. Eingefasst ist er Material, nicht
 * Anweisung — der Vorspann sagt deshalb, wofür er gilt: für Stil, Aufbau und
 * Wortwahl dieses Textes, wie die Vorlage, die er ersetzt. */
function sectionOverrideBlock(title: string, text: string, lvName: string, fence: Fence): string {
  return `**${title}** — vom Landesverband ${lvName} gepflegt. Richte Aufbau, Stil und Wortwahl des Textes nach diesem Abschnitt:\n\n${fence(text, lvName)}`;
}

const SITUATION_MISSING =
  'Zur politischen Lage im Land ist nichts hinterlegt. Nenne Regierung und Koalition nur, wenn sie aus den Quellen hervorgehen.';

/**
 * Setzt die `{{lv:…}}`-Platzhalter und die Abschnitte ein. Ohne Ebene (kein
 * Verband, nichts gepflegt) werden sie trotzdem ersetzt — ein rohes
 * `{{lv:zitatgeber}}` im Prompt lädt das Modell zum Erfinden ein, und ein
 * Abschnitt ohne Text des Verbands trägt seine Vorlage. `untrusted` meldet,
 * ob eingefasster LV-Text dazukam.
 */
export function substituteLandesverbandRefs(
  text: string,
  layer: LandesverbandRecipeLayer | null,
  options: { fenced: boolean }
): { text: string; untrusted: boolean } {
  const fence = options.fenced ? FENCED : PLAIN;
  let untrusted = false;
  let out = text;
  if (out.includes(ZITATGEBER_REF)) {
    out = out.split(ZITATGEBER_REF).join(spokespeopleBlock(layer, fence));
    untrusted ||= options.fenced && (layer?.spokespeople.length ?? 0) > 0;
  }
  if (out.includes(LAGE_REF)) {
    const lines = situationLines(layer);
    const block =
      layer && lines.length > 0
        ? fence(lines.join('\n'), layer.landesverbandName)
        : SITUATION_MISSING;
    out = out.split(LAGE_REF).join(block);
    untrusted ||= options.fenced && lines.length > 0;
  }
  // Abschnitte zuletzt: der Text des Verbands läuft durch keine weitere
  // Ersetzung — ein `{{lv:…}}` darin öffnete sonst einen Zaun im Zaun.
  out = renderRecipeSections(out, (section) => {
    const override = layer?.sections.get(section.key);
    if (!layer || !override) return section.defaultText;
    untrusted ||= options.fenced;
    return options.fenced
      ? sectionOverrideBlock(section.title, override, layer.landesverbandName, fence)
      : override;
  });
  return { text: out, untrusted };
}

/** Hängt die „Vorgaben des Landesverbands" an — immer eingefasst, immer nach
 * dem Rumpf, auch nach einer persönlichen Fassung des Rezepts. */
export function appendLandesverbandNote(
  body: string,
  layer: LandesverbandRecipeLayer | null
): { body: string; untrusted: boolean } {
  if (!layer?.note) return { body, untrusted: false };
  return {
    body: `${body}\n\n### Vorgaben des Landesverbands\n\nDer Landesverband ${layer.landesverbandName} gibt für dieses Rezept zusätzlich vor:\n\n${FENCED(layer.note, layer.landesverbandName)}`,
    untrusted: true,
  };
}

/**
 * Gehört die Person zur Landesgeschäftsstelle dieses Verbands? Gemessen am
 * LV-Projekt (`groups.auto_landesverband`): automatisch Admin wird dort nur,
 * wer die LGS-Rolle UND eine bestätigte Mail auf der LV-Domain hat, alle
 * anderen nur per Einladung. Die selbst eingetragene Rolle allein reicht
 * nicht. Dieselbe Regel steht als SQL in `textFormRepository.ts`
 * (`GROUP_SHARE_EXISTS`) für die Reichweite `lgs` der Freigaben.
 */
const NOTE_FOR_VIEWER_SQL = `SELECT n.note FROM landesverband_recipe_notes n
   WHERE n.landesverband_id = $1 AND n.skill_mention = $2
     AND (n.audience = 'members' OR EXISTS (
       SELECT 1 FROM groups lg
         JOIN group_memberships gm
           ON gm.group_id = lg.id AND gm.user_id = $3::uuid AND gm.is_active = TRUE
        WHERE lg.auto_landesverband = n.landesverband_id AND lg.deleted_at IS NULL
     ))`;

/** Lädt die Ebene für (Verband, Rezept, Person). `null`, wenn es den Verband nicht gibt.
 * Eine Vorgabe mit Reichweite `lgs` kommt nur für die Landesgeschäftsstelle mit. */
export async function loadLandesverbandRecipeLayer(
  landesverbandId: string,
  mention: string,
  userId: string | null
): Promise<LandesverbandRecipeLayer | null> {
  const db = getDrizzleInstance();
  const [lv] = await db
    .select({
      name: landesverbaende.name,
      headOfGovernment: landesverbaende.head_of_government,
      coalition: landesverbaende.coalition,
      inStateParliament: landesverbaende.in_state_parliament,
    })
    .from(landesverbaende)
    .where(eq(landesverbaende.id, landesverbandId));
  if (!lv) return null;
  const [spokespeople, noteRow, sectionRows] = await Promise.all([
    listLandesverbandSpokespeople(landesverbandId),
    getPostgresInstance().queryOne<{ note: string }>(NOTE_FOR_VIEWER_SQL, [
      landesverbandId,
      mention,
      userId,
    ]),
    db
      .select({
        key: landesverbandRecipeSections.section_key,
        body: landesverbandRecipeSections.body,
      })
      .from(landesverbandRecipeSections)
      .where(
        and(
          eq(landesverbandRecipeSections.landesverband_id, landesverbandId),
          eq(landesverbandRecipeSections.skill_mention, mention)
        )
      ),
  ]);
  return {
    landesverbandName: lv.name,
    spokespeople,
    situation: {
      headOfGovernment: lv.headOfGovernment,
      coalition: lv.coalition,
      inStateParliament: lv.inStateParliament,
    },
    note: noteRow?.note ?? null,
    sections: new Map(sectionRows.map((row) => [row.key, row.body])),
  };
}

/** `profiles.landesverband_id` — dieselbe Mitgliedschaft wie Marktplatz und LV-weite Freigaben. */
export async function getProfileLandesverbandId(userId: string): Promise<string | null> {
  const row = await getPostgresInstance().queryOne<{ landesverband_id: string | null }>(
    'SELECT landesverband_id FROM profiles WHERE id = $1::uuid',
    [userId]
  );
  return row?.landesverband_id ?? null;
}
