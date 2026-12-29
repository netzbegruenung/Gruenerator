/**
 * `recipes` — Rezepte und eigene Textformen („Texte anlernen") im agentischen
 * Loop.
 *
 * EIN Werkzeug mit `action`-Enum wie `userAgentTools.ts` (Katalogbudget).
 * `rezept_laden` (`recipeTools.ts`) WENDET ein Rezept an; dieses Werkzeug
 * VERWALTET: welche Rezepte es gibt, was in einer eigenen Textform steckt,
 * eine neue anlegen — aus Beispielen angelernt oder aus einer Beschreibung
 * entworfen (`draftRecipeSpec`, derselbe Entwurf wie „Rezept erstellen" in der
 * Agentura) —, Titel/Beschreibung/Icon/Anweisungen ändern, Beispiele
 * nachschieben, löschen. Bis 09/2026 ging das nur über die Einstellungen — der
 * Chat konnte nicht einmal sagen, ob die Person einen eigenen Presse-Stil
 * hinterlegt hat.
 *
 * Gatter, nach Wirkung sortiert:
 * - Karte (`confirm_action`): mit einem Projekt teilen — die Mitglieder sehen
 *   das Rezept danach. Ausgeführt in `confirmController.executeAction`, wie
 *   `user_agents.share_to_group`.
 * - `confirm=true` im Werkzeug: Löschen.
 * - direkt: anlegen, ändern und ergänzen — privat, umkehrbar (delete), nur die
 *   Person selbst sieht die Textform. Die Analyse ist ein Modellaufruf; die Deckel
 *   aus dem Contract (`MAX_TEXT_FORM_EXAMPLES`, `_TOTAL_CHARS`) gelten hier wie
 *   am HTTP-Pfad, damit ein langer Anhang das Kontextfenster nicht sprengt.
 *
 * Parteiinterne Grenze (CLAUDE.md): die Rümpfe der Systemrezepte liegen in
 * `INTERN_CONTENT_DIR`. Dieses Werkzeug kennt sie NICHT — es importiert
 * `getInternalSkillPrompt` nicht und gibt für ein Systemrezept nur Titel und
 * Beschreibung aus dem öffentlichen Frontmatter zurück. Der Stilblock einer
 * eigenen Textform ist dagegen Nutzertext und darf zurück.
 *
 * Überschreiben: eine eigene Textform mit der Mention eines Systemrezepts
 * ersetzt dessen Rumpf (`kind: 'preset'` für die vier Textyp-Schlüssel,
 * `kind: 'recipe'` für ein Landesverbands-Rezept — dieselbe Zuteilung wie
 * `userTextFormsContractRouter.save`, über die gemeinsame Regel in
 * `resolveTextFormKind`). Ein Systemrezept ohne Landesverband
 * (`wahlpruefstein`) ist nicht überschreibbar; das sagt das Werkzeug, statt
 * die Mention still als `custom` zu speichern, was die Route mit 409 abweist.
 *
 * Keine Veröffentlichungs-Aktion: `public_ownership` ist eine menschliche
 * Rechtsversicherung für die Auflistung in der Agentura, die ein Modell nicht
 * selbst abgeben darf. Die Projekt-Freigabe dagegen läuft über eine Karte —
 * das Modell fordert sie an, die Person bestätigt sie; so kann es die
 * Sichtbarkeit nicht ausweiten und die eigene Rückfrage gleich mitbeantworten.
 * Ein angepasstes Systemrezept ist nicht teilbar (`isShareableTextForm`); das
 * sagt das Werkzeug schon vor der Karte.
 *
 * Dienste kommen über `ctx.deps` herein, damit der Test ohne Postgres und
 * Modellaufruf jede Aktion durchspielen kann.
 */
import {
  MAX_TEXT_FORM_EXAMPLES,
  MAX_TEXT_FORM_EXAMPLES_TOTAL_CHARS,
  MAX_TEXT_FORM_STYLE_CHARS,
  MAX_TEXT_FORM_TITLE_CHARS,
  draftRecipeBodySchema,
  textFormDescriptionSchema,
  textFormExamplesChars,
  textFormIconKeySchema,
  textFormTypeSchema,
  type TextForm,
  type TextFormKind,
  type TextFormType,
  type DraftedRecipeSpec,
} from '@gruenerator/contracts';
import {
  DEFAULT_AGENT_ICON,
  hasSystemRecipe,
  isSuggestedAgentIcon,
  landesverbandIdsForRoles,
  type RoleLandesverbandInput,
} from '@gruenerator/shared/agents';
import { tool, type Tool } from 'ai';
import { z } from 'zod';

import { CURRENT_PRODUCT } from '../../../config/product.js';
import { findGroups } from '../../../services/groups/groupQueries.js';
import { loadUserRoles } from '../../../services/roles/userRoles.js';
import {
  analyzeTextForm,
  textFormLabel,
  textTypeLabel,
} from '../../../services/user/textFormAnalysisService.js';
import { draftRecipeSpec } from '../../../services/user/textFormDraftService.js';
import {
  deriveRecipeMention,
  normalizeTextFormMention,
  resolveTextFormKind,
} from '../../../services/user/textFormKind.js';
import {
  deleteTextForm,
  listTextForms,
  upsertTextForm,
} from '../../../services/user/textFormRepository.js';
import { isShareableTextForm } from '../../../services/user/textFormVisibility.js';
import { collectTakenMentions } from '../../userTextForms/textFormRouterHelpers.js';
import { awaitingConfirmation } from '../services/awaitingConfirmation.js';
import { emitToolConfirmAction, newActionId } from '../services/confirmActionService.js';

import {
  groundNote,
  groundRows,
  makeRow,
  NO_SESSION,
  refuseForbiddenAction,
  requireUserId,
  type PersonalToolCtx,
} from './personalDataTools.js';
import { buildRecipeCatalog } from './recipeCatalog.js';

import type { PendingAction } from '../../../agents/langgraph/ChatGraph/types.js';

export interface RecipeToolDeps {
  listTextForms: typeof listTextForms;
  upsertTextForm: typeof upsertTextForm;
  deleteTextForm: typeof deleteTextForm;
  analyzeTextForm: typeof analyzeTextForm;
  /** Der Entwurf hinter „Rezept erstellen" in der Agentura: Beschreibung → Titel, Mention, Anweisungen. */
  draftRecipeSpec: typeof draftRecipeSpec;
  /** Alle Rezepte, die das Modell kennen darf — dieselbe Liste wie `rezept_laden`. */
  recipeCatalog: typeof buildRecipeCatalog;
  /** Nur wenn der State keine Rollen trägt (MCP): die Zuteilung der LV-Rezepte. */
  loadUserRoles: typeof loadUserRoles;
  findGroups: typeof findGroups;
}

/** `PersonalToolCtx` plus optionale Fakes — der Katalog reicht den Ctx ohne `deps`. */
export type RecipeToolCtx = PersonalToolCtx & { deps?: Partial<RecipeToolDeps> };

export function resolveRecipeDeps(partial: Partial<RecipeToolDeps> | undefined): RecipeToolDeps {
  return {
    listTextForms: partial?.listTextForms ?? listTextForms,
    upsertTextForm: partial?.upsertTextForm ?? upsertTextForm,
    deleteTextForm: partial?.deleteTextForm ?? deleteTextForm,
    analyzeTextForm: partial?.analyzeTextForm ?? analyzeTextForm,
    draftRecipeSpec: partial?.draftRecipeSpec ?? draftRecipeSpec,
    recipeCatalog: partial?.recipeCatalog ?? buildRecipeCatalog,
    loadUserRoles: partial?.loadUserRoles ?? loadUserRoles,
    findGroups: partial?.findGroups ?? findGroups,
  };
}

const NOT_FOUND = 'Kein eigenes Rezept mit dieser Mention gefunden.';
const LIBRARY_READ_ONLY =
  'Das ist ein gespeichertes Rezept einer anderen Person. Es lässt sich nutzen, aber hier weder ändern, ergänzen, teilen noch löschen.';
const SYSTEM_BODY_NOTE =
  'Das ist ein mitgeliefertes Rezept. Sein Text wird über rezept_laden angewendet und ist hier nicht einsehbar.';
const TYPE_SYSTEM = 'Rezept';
const TYPE_USER = 'Eigenes Rezept';
const TYPE_LIBRARY = 'Gespeichertes Rezept';

const RECIPES_PAGE = CURRENT_PRODUCT.partyMembership ? 'Grüneratoren' : 'Projekte';
export const RECIPES_SETTINGS_URL = CURRENT_PRODUCT.partyMembership
  ? '/grueneratoren'
  : '/projekte';

/** Wie viel Beispieltext und Stilblock die Antwort zeigt. */
const EXAMPLE_PREVIEW_CHARS = 200;
const EXAMPLE_PREVIEW_COUNT = 5;
const STYLE_ANSWER_CHARS = 1500;

const KIND_LABEL: Record<TextFormKind, string> = {
  preset: 'Eigener Stil für ein mitgeliefertes Rezept',
  recipe: 'Eigener Stil für ein Landesverbands-Rezept',
  custom: 'Eigenes Rezept',
};

export function recipeUrl(mention: string): string {
  return `/agentura/rezept/${mention}`;
}

function recipeEditUrl(mention: string): string {
  return `${recipeUrl(mention)}/bearbeiten`;
}

const RECIPE_CREATOR_URL = '/agentura/rezept/neu';

/** Ein unbekannter Icon-Schlüssel wird auf das Standardicon geklemmt; leer heißt „nicht gesetzt". */
function clampIconKey(raw: string | undefined): string | null {
  const key = raw?.trim();
  if (!key) return null;
  return isSuggestedAgentIcon(key) ? key : DEFAULT_AGENT_ICON;
}

/**
 * `shareMode`/`isPublic` als eine der drei Stufen, die die Person hier zu
 * sehen bekommt. `authenticated` ohne `isPublic` ist von hier aus nicht
 * herstellbar (nur die Projekt-Freigabe, s. Docblock) und zeigt sich darum als
 * „privat".
 */
function visibilityLabel(form: TextForm): string {
  if (form.isPublic) return 'öffentlich im Marktplatz';
  if (form.shareMode === 'groups') return 'mit Projekten geteilt';
  return 'privat';
}

function truncate(text: string, max: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}

/** Trimmt, wirft Leeres weg, prüft Anzahl und Gesamtbudget — dieselben Deckel wie der Contract. */
function normalizeExamples(
  raw: readonly string[] | undefined,
  already: ReadonlyArray<{ content: string }> = []
): Array<{ content: string }> | { error: string } {
  const fresh = (raw ?? []).map((e) => e.trim()).filter(Boolean);
  if (fresh.length === 0) return { error: 'examples braucht mindestens einen Beispieltext.' };
  const merged = [...already, ...fresh.map((content) => ({ content }))];
  if (merged.length > MAX_TEXT_FORM_EXAMPLES) {
    return {
      error: `Höchstens ${MAX_TEXT_FORM_EXAMPLES} Beispiele je Rezept (jetzt wären es ${merged.length}).`,
    };
  }
  const chars = textFormExamplesChars(merged);
  if (chars > MAX_TEXT_FORM_EXAMPLES_TOTAL_CHARS) {
    return {
      error: `Alle Beispiele zusammen dürfen höchstens ${MAX_TEXT_FORM_EXAMPLES_TOTAL_CHARS.toLocaleString('de-DE')} Zeichen haben (jetzt ${chars.toLocaleString('de-DE')}).`,
    };
  }
  return merged;
}

// ---------------------------------------------------------------------------
// Das Werkzeug
// ---------------------------------------------------------------------------

export function makeRecipesTool(ctx: RecipeToolCtx): Tool {
  const { state, sse, threadId, sourceRegistry } = ctx;
  const deps = resolveRecipeDeps(ctx.deps);
  const userLocale = state.userLocale ?? null;

  return tool({
    description: `Verwaltet Rezepte und die eigenen Rezepte der Person („Texte anlernen"): welche Rezepte es gibt, was in einem eigenen Rezept steckt, ein neues Rezept aus einer Beschreibung oder aus Beispieltexten anlegen, ändern, Beispiele ergänzen, löschen. recipes verwaltet, rezept_laden wendet an.

NUTZE FÜR: alle verfügbaren und eigenen Rezepte auflisten (list), Details ansehen — bei einem eigenen Rezept Beispiele, Stilblock und Textsorte, bei einem mitgelieferten Rezept nur Titel und Beschreibung (get mit mention), ein neues Rezept aus einer Beschreibung anlegen — „erstell mir ein Rezept für OV-Einladungen", „bau ein Rezept, das Pressemitteilungen kürzer macht" (create mit brief; optional title, mention, description, iconKey), aus Beispieltexten ein eigenes Rezept anlernen — „lern meinen Schreibstil", „so schreibe ich Instagram-Posts" (create mit title, examples; optional mention, textType), Titel, Beschreibung, Icon oder Anweisungen eines eigenen Rezepts ändern (update mit mention und den neuen Feldern; die mention selbst bleibt), Beispiele zu einem eigenen Rezept nachschieben (add_examples mit mention, examples), ein eigenes Rezept mit einem Projekt teilen (share_to_group mit mention und groupName; wird der Person als Karte zur Bestätigung angezeigt — kündige es nicht als geteilt an), ein eigenes Rezept löschen (delete mit mention und confirm=true nach Zustimmung).

NICHT für: ein Rezept ANWENDEN, also einen Text in einer Form schreiben (dafür 'rezept_laden'), einen bestehenden Grünerator-Agenten ändern (dafür 'user_agents'; neue Agents gibt es nicht mehr, wer einen möchte, bekommt ein Rezept), den Text eines mitgelieferten Rezepts lesen (nicht einsehbar).

brief ist die Beschreibung der Person, was das Rezept tun soll — Textsorte, Anlass, Ton, Aufbau —, möglichst in ihren eigenen Worten und vollständig. Die Beispiele für create und add_examples sind die Texte der Person selbst — aus der Nachricht oder aus angehängten Dokumenten; übergib sie wörtlich, je Beispiel ein Eintrag. Ein eigenes Rezept mit der Mention eines mitgelieferten Rezepts (presse, instagram, facebook oder ein Landesverbands-Rezept) ersetzt dessen Stilvorgaben; ohne solche Mention entsteht ein zusätzliches Rezept, das im Chat als @mention nutzbar ist. Anlegen dauert einige Sekunden (Entwurf bzw. Stilanalyse); zeig der Person danach die Anweisungen und den Link zum Bearbeiten.`,
    inputSchema: z.object({
      action: z.enum([
        'list',
        'get',
        'create',
        'update',
        'add_examples',
        'share_to_group',
        'delete',
      ]),
      mention: z
        .string()
        .optional()
        .describe(
          'Mention des Rezepts, aus list Feld ref (get, update, add_examples, share_to_group, delete; create: optional, sonst aus title bzw. dem Entwurf)'
        ),
      title: z
        .string()
        .max(MAX_TEXT_FORM_TITLE_CHARS)
        .optional()
        .describe('Anzeigename (create; bei create mit brief optional, update)'),
      brief: draftRecipeBodySchema.shape.description
        .optional()
        .describe('Beschreibung, was das neue Rezept tun soll (create ohne examples)'),
      instructions: z
        .string()
        .max(MAX_TEXT_FORM_STYLE_CHARS)
        .optional()
        .describe(
          'Neue Anweisungen (Stilblock) eines eigenen Rezepts, vollständig statt als Diff (update)'
        ),
      textType: textFormTypeSchema
        .optional()
        .describe('Textsorte der Beispiele, wenn sie zu einer passt (create)'),
      examples: z
        .array(z.string().max(MAX_TEXT_FORM_EXAMPLES_TOTAL_CHARS))
        .max(MAX_TEXT_FORM_EXAMPLES)
        .optional()
        .describe('Beispieltexte der Person, je Eintrag ein Text (create, add_examples)'),
      description: textFormDescriptionSchema
        .optional()
        .describe('Kurzbeschreibung für den Marktplatz und die @-Auswahl (create, update)'),
      iconKey: textFormIconKeySchema
        .optional()
        .describe(
          'Icon-Schlüssel aus dem Icon-Katalog (create, update); ein unbekannter Schlüssel wird auf ein Standardicon geklemmt'
        ),
      groupName: z.string().optional().describe('Zielprojekt (share_to_group)'),
      confirm: z
        .boolean()
        .default(false)
        .describe('Nur bei delete: erst true setzen, nachdem die Person zugestimmt hat.'),
      limit: z.number().int().min(1).max(60).default(40),
    }),
    execute: async (args) => {
      const userId = requireUserId(state);
      if (!userId) return { error: NO_SESSION };
      const { action } = args;

      if (action === 'list') return listRecipes(userId, args.limit);
      if (action === 'create') return createTextForm(userId, args);

      // Alle weiteren Aktionen zielen auf EINE Mention.
      const mention = args.mention?.trim() ? normalizeTextFormMention(args.mention) : '';
      if (!mention) return { error: 'Diese Aktion braucht mention (aus list, Feld ref).' };

      if (action === 'get') return getRecipe(userId, mention);

      const forbidden = refuseForbiddenAction(state);
      if (forbidden) return forbidden;

      // Geteilte Textformen sind lesbar, aber fremd — ergänzen und löschen darf
      // nur die Eigentümer*in; die Repository-Queries prüfen das ohnehin, aber
      // die Antwort soll sagen, WARUM.
      const own = (await deps.listTextForms(userId)).find(
        (f) => f.mention === mention && !f.sharedFromGroup
      );
      if (!own) {
        // Ein gespeichertes Rezept einer anderen Person steht im Katalog, gehört
        // aber nicht der Person — die Antwort soll sagen, WARUM nichts geht.
        const saved = (
          await deps.recipeCatalog({ userLocale, userId, roles: state.userRoles ?? null })
        ).find((e) => e.origin === 'library' && e.key === mention);
        return { error: saved ? LIBRARY_READ_ONLY : NOT_FOUND };
      }

      if (action === 'update') return updateTextForm(userId, own, args);
      if (action === 'add_examples') return addExamples(userId, own, args.examples);
      if (action === 'share_to_group') return shareCard(userId, own, args.groupName);

      // delete
      // Kein Mensch am Lauf: der `confirm=true`-Zweischritt bestätigt sich hier
      // selbst, und die Karte, die fragen würde, ginge an einen stummen Sink.
      if (!threadId) return { error: 'Löschen ist in diesem Kontext nicht möglich.' };
      if (!args.confirm) {
        const ask = `Soll das Rezept „${own.title}" (@${own.mention}) wirklich gelöscht werden? Frage die Person und rufe delete erst mit confirm=true erneut auf.`;
        groundNote(sourceRegistry, 'Bestätigung nötig', ask);
        return { needsConfirmation: true, note: ask };
      }
      const deleted = await deps.deleteTextForm(userId, own.mention);
      if (!deleted) return { error: NOT_FOUND };
      const note = hasSystemRecipe(own.mention)
        ? `Rezept „${own.title}" wurde gelöscht — @${own.mention} nutzt wieder die mitgelieferten Vorgaben.`
        : `Rezept „${own.title}" (@${own.mention}) wurde gelöscht.`;
      groundNote(sourceRegistry, 'Gelöscht', note);
      return { ok: true, note };
    },
  });

  async function lvIdsFor(userId: string): Promise<readonly string[] | null> {
    // Der Chat-State trägt die Profilrollen; der MCP-Ctx nicht. Ohne Rollen
    // ließe `checkRecipeOverride` alles durch („nicht bekannt"), und jede*r
    // könnte sich per MCP auf das Rezept eines fremden Landesverbands setzen —
    // darum werden sie hier nachgeladen, wie es die HTTP-Route tut.
    const roles: readonly RoleLandesverbandInput[] =
      state.userRoles ?? (await deps.loadUserRoles(userId));
    return landesverbandIdsForRoles(roles, userLocale ?? 'de-DE');
  }

  // -------------------------------------------------------------------------
  // list — Katalog (System + eigene), Überschreibungen markiert
  // -------------------------------------------------------------------------

  async function listRecipes(userId: string, limit: number): Promise<Record<string, unknown>> {
    const [catalog, forms] = await Promise.all([
      deps.recipeCatalog({ userLocale, userId, roles: state.userRoles ?? null }),
      deps.listTextForms(userId),
    ]);
    // Presets und Rezept-Stile stehen nicht als eigene Zeile im Katalog — sie
    // sind die Zeile des Systemrezepts, nur mit eigenem Rumpf. Hier sichtbar
    // machen, sonst weiß das Modell nicht, dass „presse" für diese Person
    // nicht die Standardvorgaben meint.
    const overridden = new Map(
      forms.filter((f) => f.kind !== 'custom' && !f.sharedFromGroup).map((f) => [f.mention, f])
    );
    const results = catalog.slice(0, limit).map((e) => {
      const override = e.source === 'system' ? overridden.get(e.mention) : undefined;
      const snippet = override
        ? `${e.description} · eigener Stil hinterlegt („${override.title}"), ersetzt die mitgelieferten Vorgaben`
        : e.origin === 'library'
          ? `${e.description} · gespeichert${e.ownerName ? ` von ${e.ownerName}` : ''}, nur lesbar`
          : e.description;
      return makeRow(
        e.title,
        e.source === 'system' ? recipeUrl(e.mention) : RECIPES_SETTINGS_URL,
        e.source === 'system' ? TYPE_SYSTEM : e.origin === 'library' ? TYPE_LIBRARY : TYPE_USER,
        snippet,
        e.key
      );
    });
    if (results.length === 0) {
      const note = `Es sind keine Rezepte verfügbar. Eigene Rezepte lassen sich hier mit create oder unter ${RECIPES_PAGE} (${RECIPES_SETTINGS_URL}) anlernen.`;
      groundNote(sourceRegistry, 'Rezepte', note);
      return { resultCount: 0, results: [], note };
    }
    groundRows(sourceRegistry, results);
    return {
      resultCount: results.length,
      results,
      ...(catalog.length > limit ? { note: `Nur die ersten ${limit} von ${catalog.length}.` } : {}),
    };
  }

  // -------------------------------------------------------------------------
  // get — eigene Textform mit Stilblock; Systemrezept nur mit Frontmatter
  // -------------------------------------------------------------------------

  async function getRecipe(userId: string, mention: string): Promise<Record<string, unknown>> {
    const form = (await deps.listTextForms(userId)).find((f) => f.mention === mention);
    if (form) return describeTextForm(form);

    const entry = (
      await deps.recipeCatalog({ userLocale, userId, roles: state.userRoles ?? null })
    ).find((e) => e.key === mention || e.mention === mention);
    if (!entry) return { error: `Kein Rezept und kein eigenes Rezept „${mention}" gefunden.` };

    if (entry.origin === 'library') {
      const owner = entry.ownerName ? ` von ${entry.ownerName}` : '';
      const note = `Gespeichertes Rezept${owner} — nutzbar über rezept_laden, hier nicht änderbar.`;
      sourceRegistry.register([
        {
          source: 'eigene-inhalte',
          title: `Rezept: ${entry.title}`,
          content: [
            `Rezept „${entry.title}" (@${entry.mention})`,
            `Beschreibung: ${entry.description}`,
            note,
          ].join('\n'),
          url: RECIPES_SETTINGS_URL,
        },
      ]);
      return {
        recipe: {
          mention: entry.mention,
          key: entry.key,
          title: entry.title,
          description: entry.description,
          source: 'user',
          origin: 'library',
          ownerName: entry.ownerName,
          readOnly: true,
          note: LIBRARY_READ_ONLY,
          url: RECIPES_SETTINGS_URL,
        },
      };
    }

    const url = recipeUrl(entry.mention);
    const lines = [
      `Rezept „${entry.title}" (@${entry.mention}) — ${url}`,
      `Beschreibung: ${entry.description}`,
      SYSTEM_BODY_NOTE,
    ];
    sourceRegistry.register([
      { source: 'eigene-inhalte', title: `Rezept: ${entry.title}`, content: lines.join('\n'), url },
    ]);
    return {
      recipe: {
        mention: entry.mention,
        title: entry.title,
        description: entry.description,
        source: 'system',
        readOnly: true,
        note: SYSTEM_BODY_NOTE,
        url,
      },
    };
  }

  function describeTextForm(form: TextForm): Record<string, unknown> {
    const url = RECIPES_SETTINGS_URL;
    const style = truncate(form.styleBlock, STYLE_ANSWER_CHARS);
    const styleTruncated = style.length < form.styleBlock.replace(/\s+/g, ' ').trim().length;
    const examples = form.examples
      .slice(0, EXAMPLE_PREVIEW_COUNT)
      .map((e) => truncate(e.content, EXAMPLE_PREVIEW_CHARS));
    const overrides = hasSystemRecipe(form.mention);
    const lines = [
      `Rezept „${form.title}" (@${form.mention}) — ${url}`,
      `Art: ${KIND_LABEL[form.kind]}${overrides ? ` — ersetzt die Vorgaben von @${form.mention}` : ''}`,
      `Beschreibung: ${form.description ?? '—'}`,
      `Sichtbarkeit: ${visibilityLabel(form)}`,
      `Textsorte: ${form.textType ? textTypeLabel(form.textType) : '—'}`,
      `Beispiele: ${form.examples.length}${examples.length ? ` — ${examples.map((e) => `„${e}"`).join(' · ')}` : ''}`,
      `Angelernt am: ${form.analyzedAt ? form.analyzedAt.slice(0, 10) : '—'}`,
      ...(form.sharedFromGroup
        ? [`Geteilt aus Projekt „${form.sharedFromGroup}" — nur benutzbar, nicht änderbar.`]
        : []),
      `Stilblock${styleTruncated ? ' (gekürzt)' : ''}: ${style}`,
    ];
    sourceRegistry.register([
      {
        source: 'eigene-inhalte',
        title: `Rezept: ${form.title}`,
        content: lines.join('\n'),
        url,
      },
    ]);
    return {
      recipe: {
        mention: form.mention,
        title: form.title,
        source: 'user',
        kind: form.kind,
        kindLabel: KIND_LABEL[form.kind],
        textType: form.textType,
        textTypeLabel: form.textType ? textTypeLabel(form.textType) : null,
        description: form.description,
        iconKey: form.iconKey,
        visibility: visibilityLabel(form),
        overridesSystemRecipe: overrides,
        exampleCount: form.examples.length,
        examples,
        styleBlock: style,
        styleTruncated,
        analyzedAt: form.analyzedAt,
        sharedFromGroup: form.sharedFromGroup,
        readOnly: form.sharedFromGroup != null,
        url,
      },
    };
  }

  // -------------------------------------------------------------------------
  // create — aus Beispielen (analysieren) oder aus brief (entwerfen) → speichern (direkt)
  // -------------------------------------------------------------------------

  async function createTextForm(
    userId: string,
    args: {
      title?: string | undefined;
      mention?: string | undefined;
      textType?: TextFormType | undefined;
      brief?: string | undefined;
      examples?: string[] | undefined;
      description?: string | undefined;
      iconKey?: string | undefined;
    }
  ): Promise<Record<string, unknown>> {
    const forbidden = refuseForbiddenAction(state);
    if (forbidden) return forbidden;

    // Beispiele schlagen die Beschreibung: wer eigene Texte mitgibt, will den
    // eigenen Stil angelernt haben, nicht einen erfundenen.
    const brief = args.brief?.trim() ?? '';
    const fromBrief = brief !== '' && !(args.examples ?? []).some((e) => e.trim());

    let examples: Array<{ content: string }> = [];
    if (!fromBrief) {
      if (!args.title?.trim()) return { error: 'create braucht title — den Namen des Rezepts.' };
      const normalized = normalizeExamples(args.examples);
      if ('error' in normalized) {
        return {
          error: `${normalized.error} Ohne Beispiele geht create mit brief — einer Beschreibung, was das Rezept tun soll.`,
        };
      }
      examples = normalized;
    }

    const ownForms = await deps.listTextForms(userId);

    let draft: DraftedRecipeSpec | null = null;
    if (fromBrief) {
      try {
        draft = await deps.draftRecipeSpec({
          messages: [{ role: 'user', content: brief }],
          takenMentions: collectTakenMentions(ownForms),
        });
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        return {
          error: `Der Entwurf für das Rezept ist fehlgeschlagen (${reason}). Es wurde nichts gespeichert — später erneut versuchen oder unter ${RECIPE_CREATOR_URL} anlegen.`,
        };
      }
      if (!draft.styleBlock) {
        return { error: 'Der Entwurf hat keine Anweisungen ergeben. Es wurde nichts gespeichert.' };
      }
    }

    // Explizit genannte Felder gewinnen gegen den Entwurf — wie bei `user_agents`.
    const title = (args.title?.trim() || draft?.title || '').slice(0, MAX_TEXT_FORM_TITLE_CHARS);
    const requested = args.mention?.trim()
      ? normalizeTextFormMention(args.mention)
      : (draft?.mention ?? deriveRecipeMention(title));

    // Welche Art entsteht — dieselbe Regel wie `userTextFormsContractRouter.save`.
    // Sie läuft VOR der Kollisionsprüfung, weil sie die Mention noch
    // verschiebt: ein zurückgezogenes Kürzel löst auf seinen Nachfolger auf
    // (`presse-hessen` → `presse-hessen-partei`). Gespeichert und geprüft wird
    // deshalb `verdict.mention`, nicht die hier abgeleitete — sonst legte das
    // Werkzeug eine Zeile an, die keine Mention je erreicht.
    const verdict = resolveTextFormKind({
      mention: requested,
      textType: args.textType ?? null,
      lvIds: await lvIdsFor(userId),
    });
    if (!verdict.ok) {
      // Zwei verschiedene Fehlerarten teilen sich hier einen Status: eine
      // ungültige Custom-Mention (Formfehler) und ein Systemrezept, das sich
      // so nicht überschreiben lässt (Zuteilung/Berechtigung) — nur Letzteres
      // gehört zu `hasSystemRecipe`.
      if (hasSystemRecipe(requested)) {
        return {
          error: `${verdict.message} Ein mitgeliefertes Rezept lässt sich so nicht überschreiben — wähle eine andere Mention, dann entsteht ein zusätzliches Rezept.`,
        };
      }
      return { error: `Ungültige Mention „${requested}": ${verdict.message}` };
    }
    const { kind, textType, mention } = verdict;

    // Eine Mention gehört genau einer Zeile; `upsert` würde die bestehende
    // still ersetzen — mitsamt allen Beispielen, die die Person dort schon
    // gesammelt hat. Dafür gibt es update und add_examples.
    const existing = ownForms.find((f) => f.mention === mention && !f.sharedFromGroup);
    if (existing) {
      return {
        error: `Das Rezept „${existing.title}" (@${mention}) gibt es schon. Ändern geht mit update, Beispiele nachschieben mit add_examples, neu anfangen mit delete.`,
      };
    }

    const description = args.description?.trim() || draft?.description || null;
    const iconKey = clampIconKey(args.iconKey) ?? draft?.iconKey ?? null;

    let styleBlock: string;
    let model: string | null;
    if (draft) {
      styleBlock = draft.styleBlock;
      model = null;
    } else {
      const analyzed = await analyzeSafely(textFormLabel(textType, title), examples);
      if ('error' in analyzed) return analyzed;
      styleBlock = analyzed.styleBlock;
      model = analyzed.model;
    }

    const form = await deps.upsertTextForm(userId, {
      kind,
      textType,
      mention,
      title,
      examples,
      styleBlock,
      model,
      description,
      iconKey,
    });
    const origin = draft
      ? 'aus deiner Beschreibung angelegt'
      : `aus ${examples.length} Beispiel${examples.length === 1 ? '' : 'en'} angelernt`;
    const note =
      kind === 'custom'
        ? `Rezept „${form.title}" ${origin} — im Chat als @${form.mention} nutzbar, ändern unter ${recipeEditUrl(form.mention)}.`
        : `Eigener Stil für @${form.mention} ${origin} — er ersetzt ab jetzt die mitgelieferten Vorgaben dieses Rezepts. Ändern unter ${RECIPES_PAGE} (${RECIPES_SETTINGS_URL}).`;
    groundNote(sourceRegistry, 'Rezept angelegt', note);
    return {
      ok: true,
      note,
      ...summarize(form),
      ...(draft ? { instructions: truncate(form.styleBlock, STYLE_ANSWER_CHARS) } : {}),
    };
  }

  // -------------------------------------------------------------------------
  // update — Titel, Beschreibung, Icon, Anweisungen (direkt, owner-scoped)
  // -------------------------------------------------------------------------

  async function updateTextForm(
    userId: string,
    form: TextForm,
    args: {
      title?: string | undefined;
      description?: string | undefined;
      iconKey?: string | undefined;
      instructions?: string | undefined;
    }
  ): Promise<Record<string, unknown>> {
    const title = args.title?.trim();
    const description = args.description?.trim();
    const iconKey = clampIconKey(args.iconKey);
    const instructions = args.instructions?.trim();
    if (!title && !description && !iconKey && !instructions) {
      return {
        error: 'update braucht mindestens eines von title, description, iconKey, instructions.',
      };
    }

    const updated = await deps.upsertTextForm(userId, {
      kind: form.kind,
      textType: form.textType,
      mention: form.mention,
      title: title ? title.slice(0, MAX_TEXT_FORM_TITLE_CHARS) : form.title,
      examples: [...form.examples],
      // Handgeschriebene Anweisungen stammen aus keiner Analyse — wie am HTTP-Pfad kein Modell.
      styleBlock: instructions ? instructions.slice(0, MAX_TEXT_FORM_STYLE_CHARS) : form.styleBlock,
      model: instructions ? null : form.model,
      // `undefined` lässt das gespeicherte Feld stehen (`mergeOptionalColumn`).
      description: description || undefined,
      iconKey: iconKey ?? undefined,
    });
    const changed = [
      title && 'Titel',
      description && 'Beschreibung',
      iconKey && 'Icon',
      instructions && 'Anweisungen',
    ].filter(Boolean);
    const note = `Rezept „${updated.title}" (@${updated.mention}) geändert: ${changed.join(', ')}.`;
    groundNote(sourceRegistry, 'Rezept geändert', note);
    return { ok: true, note, ...summarize(updated) };
  }

  // -------------------------------------------------------------------------
  // add_examples — anhängen, neu analysieren, speichern (direkt)
  // -------------------------------------------------------------------------

  async function addExamples(
    userId: string,
    form: TextForm,
    raw: string[] | undefined
  ): Promise<Record<string, unknown>> {
    const examples = normalizeExamples(raw, form.examples);
    if ('error' in examples) return examples;

    const label = textFormLabel(form.textType, form.title);
    const analyzed = await analyzeSafely(label, examples);
    if ('error' in analyzed) return analyzed;

    const updated = await deps.upsertTextForm(userId, {
      kind: form.kind,
      textType: form.textType,
      mention: form.mention,
      title: form.title,
      examples,
      styleBlock: analyzed.styleBlock,
      model: analyzed.model,
    });
    const added = examples.length - form.examples.length;
    const note = `Rezept „${updated.title}" (@${updated.mention}): ${added} Beispiel${added === 1 ? '' : 'e'} ergänzt, jetzt ${examples.length} — der Stil wurde neu analysiert.`;
    groundNote(sourceRegistry, 'Rezept ergänzt', note);
    return { ok: true, note, ...summarize(updated) };
  }

  // -------------------------------------------------------------------------
  // share_to_group — Karte
  // -------------------------------------------------------------------------

  async function shareCard(
    userId: string,
    form: TextForm,
    groupName: string | undefined
  ): Promise<Record<string, unknown>> {
    if (!threadId) return { error: 'Teilen ist in diesem Kontext nicht möglich.' };
    if (!groupName?.trim()) return { error: 'share_to_group braucht groupName.' };
    // Vor der Karte, nicht erst beim Klick: eine Karte, die nach Bestätigung
    // mit „nicht teilbar" scheitert, hätte die Person umsonst gefragt.
    if (!isShareableTextForm(form.kind, form.mention)) {
      return {
        error: `„${form.title}" (@${form.mention}) ist ein angepasstes System-Rezept — die lassen sich nicht teilen, nur eigene Rezepte.`,
      };
    }
    // Nur Projekte, in denen die Person Mitglied ist — `findGroups` liefert auch
    // öffentliche Gruppen mit leerer Rolle.
    const group = (await deps.findGroups(userId, groupName.trim(), 5)).find((g) => g.role);
    if (!group) return { error: `Kein Projekt „${groupName}" gefunden, dem du angehörst.` };
    if (form.sharedWithGroups.some((g) => g.groupId === group.id)) {
      const note = `„${form.title}" ist schon mit „${group.name}" geteilt.`;
      groundNote(sourceRegistry, 'Teilen', note);
      return { ok: true, note };
    }

    const pending: PendingAction = {
      actionId: newActionId(),
      threadId,
      userId,
      title: 'Rezept teilen',
      preview: `„${form.title}" → ${group.name}`,
      createdAt: Date.now(),
      type: 'share_text_form',
      payload: {
        mention: form.mention,
        title: form.title,
        groupId: group.id,
        groupName: group.name,
      },
    };
    await emitToolConfirmAction(sse, pending, [
      { key: 'Rezept', value: `${form.title} (@${form.mention})` },
      { key: 'Projekt', value: group.name },
      { key: 'Berechtigung', value: 'Benutzen, nicht bearbeiten' },
    ]);
    const note = `Bestätigung zum Teilen von „${form.title}" mit „${group.name}" angefordert.`;
    groundNote(sourceRegistry, 'Teilen', note);
    return awaitingConfirmation(note);
  }

  /**
   * Der Stilblock kommt aus einem Modellaufruf: fällt er aus, bekommt das
   * Modell einen weitergebbaren Fehler statt eines 500ers — und es wird nichts
   * gespeichert, denn eine Textform ohne Stilblock injiziert nichts.
   */
  async function analyzeSafely(
    label: string,
    examples: ReadonlyArray<{ content: string }>
  ): Promise<{ styleBlock: string; model: string } | { error: string }> {
    try {
      const { styleBlock, model } = await deps.analyzeTextForm(label, examples);
      // Der Contract deckelt den Stilblock; der Renderer hält sich daran, aber
      // die Zeile in der Datenbank soll es auch dann, wenn er einmal nicht tut.
      return { styleBlock: styleBlock.slice(0, MAX_TEXT_FORM_STYLE_CHARS), model };
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      return {
        error: `Die Stilanalyse ist fehlgeschlagen (${reason}). Es wurde nichts gespeichert — später erneut versuchen oder unter ${RECIPES_PAGE} (${RECIPES_SETTINGS_URL}) anlernen.`,
      };
    }
  }

  function summarize(form: TextForm): Record<string, unknown> {
    return {
      recipe: {
        mention: form.mention,
        title: form.title,
        source: 'user',
        kind: form.kind,
        kindLabel: KIND_LABEL[form.kind],
        textTypeLabel: form.textType ? textTypeLabel(form.textType) : null,
        description: form.description,
        iconKey: form.iconKey,
        visibility: visibilityLabel(form),
        overridesSystemRecipe: hasSystemRecipe(form.mention),
        exampleCount: form.examples.length,
        url: RECIPES_SETTINGS_URL,
      },
    };
  }
}
