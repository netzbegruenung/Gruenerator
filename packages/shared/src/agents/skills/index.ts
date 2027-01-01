/**
 * Skills registry — auto-generated from packages/shared/src/agents/skills/*.md.
 *
 * The `SKILLS` constant below is re-exported from `index.generated.ts`,
 * emitted by `scripts/build-skills.ts` (runs via the `build:skills`
 * package script and the `prebuild` / `predev` hooks). To add or edit a
 * skill's *metadata*, create or edit a `<mention>.md` file in this directory
 * and re-run `pnpm --filter @gruenerator/shared build:skills`.
 *
 * The files here are frontmatter ONLY. A skill's prompt body is party-internal
 * and lives in the private `netzbegruenung/gruenerator-intern` repo; the API
 * reads it at runtime from `INTERN_CONTENT_DIR`. This array ships inside the web
 * bundle and every released mobile binary, so a prompt in it is public the
 * moment it builds — and a released binary cannot be recalled. `build-skills.ts`
 * therefore rejects a markdown body outright. See CLAUDE-deployment.md and
 * apps/api/services/skills/internalPrompts.ts.
 *
 * The generated file IS committed (intentionally) so that lint-staged
 * doesn't stash it away and break type resolution in pre-commit hooks.
 * A CI check should re-run codegen and fail if the diff isn't clean.
 * Ordering is governed by the `order` frontmatter field; ties break
 * alphabetically by `mention`.
 */
import { isProductRecipe } from '../productRecipes.js';
import { type LvEbene, type SkillRole } from '../types.js';

import { SKILLS } from './index.generated.js';
import { type SystemSkill } from './types.js';

export { SKILLS };
export type { SystemSkill };

/**
 * Recipes that were split or renamed after shipping — the F1 escape hatch, with
 * an expiry.
 *
 * Each of these was a single recipe that opened with a Partei/Fraktion switch
 * the model had to resolve per turn. They are now two recipes each. Released
 * mobile binaries, persisted sidebar favourites and old threads still send the
 * retired mention, so it keeps resolving.
 *
 * They all resolve to the Partei — not because that level ranks first (there is
 * no default, the user picks), but because it is the level the recipe is
 * actually offered to: `landesverbandForRoles` unlocks Landesverband material
 * for the Landesgeschäftsstelle alone, and the same choice governs each PR
 * agent's `defaultRecipeMention`. A retired mention has to land somewhere, and
 * landing anywhere else would contradict both.
 *
 * Entfernen frühestens 2027-08.
 */
const LEGACY_SKILL_MENTIONS: Readonly<Record<string, string>> = {
  'presse-hessen': 'presse-hessen-partei',
  'presse-mv': 'presse-mv-partei',
  'presse-bayern': 'presse-bayern-partei',
  'presse-sachsen-anhalt': 'presse-sachsen-anhalt-partei',
  'presse-berlin': 'presse-berlin-partei',
};

/** The live mention for a possibly retired one. Unknown mentions pass through. */
export function canonicalSkillMention(mention: string): string {
  return LEGACY_SKILL_MENTIONS[mention.toLowerCase()] ?? mention;
}

// The mention lookups below answer for the general product. A restricted
// product's recipes are found by `mention` in `SKILLS` (see `isSkillOfProduct`).
const generalSkills = (SKILLS as readonly SystemSkill[]).filter((s) => !isProductRecipe(s));

const mentionMap = new Map<string, string>(
  generalSkills.map((skill) => [skill.mention.toLowerCase(), skill.identifier])
);

export function resolveSkillMention(alias: string): string | null {
  return mentionMap.get(canonicalSkillMention(alias).toLowerCase()) ?? null;
}

const recipeOwners = new Set<string>(generalSkills.map((skill) => skill.identifier));

/**
 * Gehört diesem Agenten mindestens ein Systemrezept? Dann steht das Rezept vor
 * ihm: der Marktplatz listet den Agenten nicht mehr, aufgelöst wird er weiter
 * (alte Threads, Links, Likes). Seit 11/2026, #6122.
 */
export function ownsSystemRecipe(agentIdentifier: string): boolean {
  return recipeOwners.has(agentIdentifier);
}

/**
 * Die Mentions der Systemrezepte, die diesen Agents gehören. Blendet ein Admin
 * einen Agent aus, gelten seine Rezepte mit als ausgeblendet — sie stehen seit
 * 11/2026 vor ihm, sonst käme das Ausgeblendete über das Rezept zurück (#6122).
 */
export function systemRecipeMentionsOf(agentIdentifiers: Iterable<string>): string[] {
  const agents = new Set(agentIdentifiers);
  return generalSkills
    .filter((skill) => agents.has(skill.identifier))
    .map((skill) => skill.mention);
}

/** Whether a mention names a shipped recipe for social media posts. */
export function isSocialRecipe(mention: string | null | undefined): boolean {
  if (!mention) return false;
  return SKILLS.some(
    (s) => s.mention.toLowerCase() === mention.toLowerCase() && s.skillCategory === 'social'
  );
}

/**
 * Gibt es zu dieser Mention ein MITGELIEFERTES Rezept?
 *
 * Der Unterschied entscheidet, ob eine angelernte Textform den Rumpf eines
 * vorhandenen Rezepts ersetzt oder für sich allein steht — und damit, ob sie im
 * Mention-Menü und im Rezeptkatalog des Modells auftauchen muss.
 *
 * Bis 10/2026 kannte `textFormTypeSchema` VIER Presets, `SKILLS` aber nur drei
 * davon als Rezept: `antrag` fehlte. Beide Listen filterten trotzdem hart auf
 * `kind === 'custom'`, mit der Begründung, Presets ritten auf der Mention ihres
 * Systemrezepts — für `antrag` stimmte das nicht, die angelernte Zeile wurde auf
 * keinem Pfad je nachgeschlagen (#2937). Seit es das Rezept `@antrag` gibt,
 * reitet auch dieses Preset auf einem Systemrezept.
 *
 * Strukturell formuliert statt auf `'antrag'` verdrahtet: kommt ein Preset dazu,
 * dessen Rezept noch fehlt, trägt dieselbe Regel.
 */
export function hasSystemRecipe(mention: string): boolean {
  return resolveSkillMention(mention) !== null;
}

const ebeneMap = new Map<string, LvEbene>(
  (SKILLS as readonly SystemSkill[]).flatMap((skill) =>
    skill.lvEbene ? [[skill.mention.toLowerCase(), skill.lvEbene] as const] : []
  )
);

/**
 * Die Landesverbands-Ebene eines Rezepts, oder `null` für alles ohne
 * Ebenentrennung (generische Rezepte, einstufige Landesverbände, unbekannte
 * Kennungen). Zurückgezogene Kennungen laufen über {@link canonicalSkillMention},
 * damit ein alter Thread dieselbe Ebene trifft wie sein Nachfolger.
 *
 * Die API schneidet damit die PM-Beispielsuche zu (`narrowLvScopeToEbene`).
 */
export function lvEbeneForSkillMention(mention: string): LvEbene | null {
  return ebeneMap.get(canonicalSkillMention(mention).toLowerCase()) ?? null;
}

const hintMap = new Map<string, NonNullable<SystemSkill['autoRoutingHint']>>(
  (SKILLS as readonly SystemSkill[]).flatMap((skill) =>
    skill.autoRoutingHint ? [[skill.mention.toLowerCase(), skill.autoRoutingHint] as const] : []
  )
);

/**
 * Die Lane-Klasse, die ein Systemrezept unter „Automatisch" verlangt, oder null.
 * Ausgewertet von `resolveAutoSelection` in der API, nach dem Hinweis des Agents.
 */
export function autoRoutingHintForSkillMention(
  mention: string
): SystemSkill['autoRoutingHint'] | null {
  return hintMap.get(canonicalSkillMention(mention).toLowerCase()) ?? null;
}

const roleMap = new Map<string, SkillRole>(
  (SKILLS as readonly SystemSkill[]).flatMap((skill) =>
    skill.rolle ? [[skill.mention.toLowerCase(), skill.rolle] as const] : []
  )
);

/**
 * Was ein Rezept im Turn regelt: `textsorte` gibt die Form vor und ist
 * exklusiv, `methode` (Bundestag-Recherche, Rechtsstand) regelt Recherche,
 * Belege und Zitierweise und stapelt sich neben einer Textsorte. Alles ohne
 * Angabe — auch angelernte Textformen und unbekannte Kennungen — ist
 * `textsorte`: das ist die Rolle, die jedes Rezept vor diesem Feld hatte.
 */
export function skillRole(mention: string): SkillRole {
  return roleMap.get(canonicalSkillMention(mention).toLowerCase()) ?? 'textsorte';
}

export function isMethodSkill(mention: string): boolean {
  return skillRole(mention) === 'methode';
}
