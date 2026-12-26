/**
 * Party-internal prompt text, loaded from disk at runtime.
 *
 * The public repo carries only *frontmatter* — for recipes
 * (`packages/shared/src/agents/skills/*.md`) and for system agents
 * (`.../agents/definitions/*.md`) alike: title, icon, category, routing
 * metadata. That is what the catalogue and the mention autocomplete need, and
 * it is harmless. The prompt text — measured corpus figures, opponent framing,
 * per-Landesverband speaker tactics, agent personas — lives here instead, in a
 * directory that is neither committed nor bundled.
 *
 * Why runtime and not codegen: both generated registries are committed on
 * purpose and ship inside the web and mobile bundles. Anything the codegen
 * touches is therefore public by construction, no matter what .gitignore says.
 * The split has to happen *after* the shared package, which is why the only
 * consumer is the API.
 *
 * Layout — one file per id, no frontmatter, body only:
 *   <INTERN_CONTENT_DIR>/skills/presse-berlin.md      (keyed by skill mention)
 *   <INTERN_CONTENT_DIR>/agents/gruenerator-antrag.md (keyed by agent identifier)
 *   <INTERN_CONTENT_DIR>/rollen/mdb-buero.md          (keyed by role baustein key)
 *
 * A missing directory is a no-op, not a crash — see the two callers for what
 * each degrades to. That keeps forks and fresh clones runnable, so the warning
 * below is the only signal that a rollout did not land. Read it as such.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { env } from '../../config/env.js';
import { toError } from '../../utils/errors/index.js';
import { createLogger } from '../../utils/logger.js';

import { CODE_RECIPE_BODIES } from './codeRecipes.js';
import { PRODUCT_SKILLS } from './productSkills.js';

const log = createLogger('internalPrompts');

const __dirname = dirname(fileURLToPath(import.meta.url));

/** Gitignored sibling checkout used in development when the env var is unset. */
const DEV_FALLBACK_DIR = resolve(__dirname, '../../../../.external/gruenerator-intern');

/**
 * Greendesk's texts are public and ship with the API. Copied next to the
 * compiled code by the `build` script, so the same relative path holds there.
 */
const GREENDESK_DIR = resolve(__dirname, '../../content/greendesk');

/** Root of the private content checkout. Also read by `wolkeShareSecrets.ts`. */
export function internContentRoot(): string {
  // Never the Grünerator's internal texts, even if the variable is set.
  if (env.PRODUCT === 'greendesk') return GREENDESK_DIR;
  return env.INTERN_CONTENT_DIR ?? DEV_FALLBACK_DIR;
}

/** Strips an accidental YAML frontmatter block — the private files carry none. */
const FRONTMATTER = /^---\r?\n[\s\S]*?\r?\n---\r?\n/;

/**
 * A `{{base:<id>}}` marker in a recipe body, replaced with `skills/_base/<id>.md`.
 *
 * The craft rules that hold for *every* Grünen press release stood copied into
 * each of the ten `presse-*` recipes, and had already drifted: the same
 * "Textsorten-Konstanten" heading carried between 1.1 and 3.1 KB of differing
 * text. One shared file, composed in here, is the fix — the per-Landesverband
 * recipe then only carries what is actually specific to it.
 */
const BASE_REF = /\{\{base:([a-z0-9-]+)\}\}\n?/g;

/** `{{recipe:<mention>}}` — see {@link resolveRecipeRefs}. */
const RECIPE_REF = /\{\{recipe:([a-z0-9-]+)\}\}\n?/g;

type Kind = 'skills' | 'agents' | 'rollen' | 'friends' | 'skills/_base';

const caches = new Map<Kind, Map<string, string>>();

/**
 * Files are keyed by mention, so a rename on either side silently leaves a
 * public recipe without a body (#5585: `antrag` vs `kommunalantrag.md`). CI cannot
 * see the private repo, so the load is the only place to notice.
 */
function warnOnRecipesWithoutBody(prompts: Map<string, string>): void {
  if (prompts.size === 0) return; // directory not rolled out — already warned
  // A code recipe (`codeRecipes.ts`) has its body here, not in the intern repo.
  const missing = PRODUCT_SKILLS.filter(
    (s) => !prompts.has(s.mention) && !(s.mention in CODE_RECIPE_BODIES)
  ).map((s) => s.mention);
  if (missing.length > 0) {
    log.warn(
      `${missing.length} public recipe(s) have no internal body: ${missing.join(', ')} — ` +
        `check skills/<mention>.md in the intern repo`
    );
  }
}

function load(kind: Kind): Map<string, string> {
  const dir = resolve(internContentRoot(), kind);
  const prompts = new Map<string, string>();

  let files: string[];
  try {
    files = readdirSync(dir).filter((f) => f.endsWith('.md'));
  } catch (error) {
    log.warn(
      `No internal ${kind} prompts at ${dir} — set INTERN_CONTENT_DIR or check the ` +
        `Salt rollout. (${toError(error).message})`
    );
    return prompts;
  }

  for (const file of files) {
    const id = file.slice(0, -'.md'.length);
    try {
      const body = readFileSync(resolve(dir, file), 'utf8').replace(FRONTMATTER, '').trim();
      if (body) prompts.set(id, body);
    } catch (error) {
      log.error(`Failed to read internal ${kind} prompt ${file}: ${toError(error).message}`);
    }
  }

  log.info(`Loaded ${prompts.size} internal ${kind} prompt(s) from ${dir}`);
  if (kind === 'skills') warnOnRecipesWithoutBody(prompts);
  return prompts;
}

function get(kind: Kind, id: string): string | null {
  let cache = caches.get(kind);
  if (!cache) {
    cache = load(kind);
    caches.set(kind, cache);
  }
  return cache.get(id) ?? null;
}

/**
 * The prompt body for a skill mention, or null when the recipe has no internal
 * body (or the directory was never rolled out). Null degrades to the agent's
 * base systemRole — the turn still answers, just without the recipe's craft
 * rules.
 *
 * Cached after the first call: Salt writes the files before the service boots,
 * so a changed prompt needs a restart, same as the codegen-backed metadata.
 */
export function getInternalSkillPrompt(mention: string): string | null {
  const body = get('skills', mention);
  if (!body) return null;
  return resolveBaseRefs(mention, resolveRecipeRefs(mention, body)).trim();
}

function resolveBaseRefs(mention: string, body: string): string {
  return body.replace(BASE_REF, (_match, id: string) => {
    const base = get('skills/_base', id);
    if (base) return `${base}\n`;
    // Dropping the marker beats shipping it: the model would otherwise be told
    // about a block it cannot see. The recipe still works, minus the shared
    // craft rules — same degradation as a missing directory.
    log.error(`Recipe ${mention} references missing base block "${id}"`);
    return '';
  });
}

/**
 * Bindet ein ganzes anderes Rezept ein (`{{recipe:<mention>}}`), samt dessen
 * `{{base:…}}`-Blöcken. Eine Landesverbands-Variante ohne eigenen Korpus
 * (`wahlpruefstein-berlin`, `presse-nrw`) ist so ihr LV-Kopf plus das
 * allgemeine Rezept, ohne dessen Text zu kopieren. Nur eine Ebene tief: ein
 * eingebundenes Rezept, das selbst ein Rezept einbindet, verliert diesen
 * Marker (geloggt) — so kann keine Schleife entstehen.
 */
function resolveRecipeRefs(mention: string, body: string): string {
  return body.replace(RECIPE_REF, (_match, id: string) => {
    const included = id === mention ? null : get('skills', id);
    if (included) {
      return `${resolveBaseRefs(
        id,
        included.replace(RECIPE_REF, (_m, nested: string) => {
          log.error(`Recipe ${id} (included by ${mention}) nests recipe "${nested}" — dropped`);
          return '';
        })
      )}\n`;
    }
    log.error(`Recipe ${mention} references missing recipe "${id}"`);
    return '';
  });
}

/**
 * The `systemRole` of a system agent, or null when it was never rolled out.
 *
 * Unlike a recipe, an agent has nothing to fall back *to* — its systemRole is
 * the persona. The caller (routes/chat/agents/agentLoader.ts) substitutes a
 * generic role and logs loudly rather than handing an empty system prompt to
 * the model, which `promptAssemblyGraph.buildSystemText` would reject outright.
 */
export function getInternalAgentPrompt(identifier: string): string | null {
  return get('agents', identifier);
}

/**
 * Der Auftrag zu einem Rollen-Baustein (`roleBausteinKey` aus
 * `@gruenerator/shared/roles`), oder null, wenn er nie ausgerollt wurde.
 *
 * Null degradiert wie ein Rezept: der Rollen-Chat fällt auf den Basis-Agenten
 * zurück und antwortet ohne Rollenzuschnitt. Der Aufrufer
 * (`services/roles/roleSystemPrompt.ts`) loggt das — anders als bei einem
 * Rezept ist es hier die einzige Wirkung, die die Rolle überhaupt hat.
 */
export function getInternalRolePrompt(key: string): string | null {
  return get('rollen', key);
}

/**
 * Ein Auftrag für Grünerator Friends außerhalb des Chats, etwa der proaktive
 * Lauf (`friends/<friendId>-proaktiv.md`). Null heißt: nicht ausgerollt — der
 * Aufrufer (`services/friends/social/composeSocial.ts`) lässt den Lauf dann aus, statt
 * mit einem leeren Auftrag zu schreiben.
 */
export function getInternalFriendPrompt(key: string): string | null {
  return get('friends', key);
}

/** How many bodies are loaded. Boot diagnostics and the prompt endpoint use it. */
export function getInternalPromptCount(kind: Kind): number {
  let cache = caches.get(kind);
  if (!cache) {
    cache = load(kind);
    caches.set(kind, cache);
  }
  return cache.size;
}
