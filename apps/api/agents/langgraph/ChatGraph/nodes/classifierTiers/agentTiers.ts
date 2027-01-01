/**
 * Tier 2, last part: what the chosen agent settles, a connected service named
 * in prose, and social posts.
 */

import { resolveSkillMention } from '@gruenerator/shared/agents';

import { escapeRegExp } from '../../../../../services/BaseSearchService/textUtils.js';
import {
  type McpClassifierServer,
  McpServerRegistry,
} from '../../../../../services/mcp/McpServerRegistry.js';
import { createLogger } from '../../../../../utils/logger.js';
import {
  POST_NOUN_PATTERN,
  SOCIAL_BARE_NOUN_PATTERN,
  SOCIAL_META_QUESTION_PATTERN,
  extractSearchTopic,
  nounNearCreateVerb,
} from '../classifierHeuristics.js';
import {
  hasExplicitSharepicWord,
  isNegatedArtifactRequest,
  stripQuotedSpans,
} from '../fastPathGuards.js';

import type { TierDecision, TurnFacts } from './turnFacts.js';

const log = createLogger('ChatGraph:Classifier');

// Content-creation agent (öffentlichkeitsarbeit) routing heuristics.
// Module-scope so V8 doesn't recompile per classification call. Hoisted out
// of the override block where they were originally inlined.
const PM_NOUN_PATTERN =
  /\b(pressemitteilung|pressemeldung|pm|presseaussendung|presse[-\s]?statement)\b/i;
const SOCIAL_NOUN_PATTERN =
  /\b(post|tweet|tweete|tweeten|posting|reel|tiktok|instagram|facebook|linkedin|twitter|social[-\s]?media)\b/i;

// Conservative prose routing for connected MCP servers: fire only when the
// message both names a connected service AND carries an imperative action shape,
// so statements ("Ich finde Notion super") never trigger a write-capable tool
// loop. Deliberately excludes opinion-/question-prone stems (finde, frag, welche)
// that read as commentary rather than a command.
export const MCP_ACTION_PATTERN =
  /(?<![\p{L}])(erstell\w*|leg\w*|f(?:ü|ue)g\w*|hinzu|aktualisier\w*|(?:ä|ae)nder\w*|l(?:ö|oe)sch\w*|entfern\w*|hol\w*|zeig\w*|list\w*|such\w*|send\w*|schick\w*|abruf\w*|abfrag\w*|(?:ö|oe)ffn\w*|starte?|wie\s+viele?|gib\s+mir)/iu;

/**
 * Returns the id of the single connected server named in the message, or null.
 * Word-boundary match on the server name (so "Brevo-Kampagne" matches "Brevo");
 * the caller gates on MCP_ACTION_PATTERN. Ambiguous (≥2 named) → null.
 */
function matchMcpServerByName(userContent: string, servers: McpClassifierServer[]): string | null {
  const hits = servers.filter((srv) => {
    const name = srv.name.trim();
    if (name.length < 3) return false;
    return new RegExp(`(?<![\\p{L}])${escapeRegExp(name)}(?![\\p{L}])`, 'iu').test(userContent);
  });
  return hits.length === 1 ? hits[0]!.id : null;
}

function looksLikeMetaQuestion(userContent: string): boolean {
  return (
    /^\s*(wie|was|wer|warum|wieso|hilfe|help)\b/i.test(userContent) &&
    /\b(du|dich|dir|funktionier\w*|kannst|machst|bist)\b/i.test(userContent)
  );
}

// Content-creation agents (e.g. öffentlichkeitsarbeit) instruct the model
// to ground every PM / social post on real LV examples. The default
// classifier rule routes "Schreib eine Pressemitteilung..." to `direct`,
// which skips the search node entirely and contradicts the agent's
// systemRole ("Nutze IMMER ..."). Force `examples` intent here so the
// search node fires before respondNode.
export function groundInExamples(facts: TurnFacts): TierDecision | null {
  const { state, startTime, userContent, temporal, complexity } = facts;
  const agentWantsExamples =
    Array.isArray(state.agentConfig.enabledTools) &&
    state.agentConfig.enabledTools.includes('examples') &&
    state.agentConfig.alwaysSearchesExamples === true;
  // For content-creation agents, the noun alone is enough — typical prompts
  // are bare noun-phrases like "Tweet zur Verkehrswende" without an explicit
  // creation verb.
  //
  // Der PM-Arm ist mit dem Verdikt weg. Er lautete „wantsPm ?
  // pressemitteilung_examples : social_post" plus `secondaryIntent:
  // 'examples'` für gemischte Aufforderungen („Tweet UND PM zu X"). Gemessen
  // erreichte er genau EINEN ausgelieferten Agenten: `alwaysSearchesExamples`
  // steht nur auf `gruenerator-ricarda-lang` (Tweets, `enabledTools:
  // ['examples']`, Sammlung `ricarda_lang_tweets`) — die LV-PR-Agenten, die
  // `pressemitteilung_examples` in `enabledTools` führen, setzen das Flag
  // nicht. Das Feld ist auch nirgends einstellbar (kein UI, keine Spalte).
  // Eine PM-Aufforderung an den Tweet-Agenten fällt jetzt in die normale
  // Klassifikation und schreibt mit dem Rezept `presse`, statt LV-PMs gegen
  // eine Tweet-Sammlung zu suchen.
  if (agentWantsExamples && userContent.length > 0) {
    if (SOCIAL_NOUN_PATTERN.test(userContent)) {
      // Das Verdikt hiess `social_post` und ist mit ihm gefallen. Was der
      // Block WOLLTE, steht in seinem eigenen Namen: `alwaysSearchesExamples`
      // — der Turn soll auf echten Posts der Kanäle gegründet sein, und
      // genau das tut `examples`. Die Kombischeibe (Karte, Sharepic-Hälfte,
      // eigene Rubrik) war nie das, wonach das Flag fragte.
      //
      // Die Textsorte trägt jetzt das Rezept: `examples` ist ein
      // Einzeldurchlauf, und die Rezeptwahl läuft über `rezept_laden` im
      // Loop (oder per @-Erwähnung) statt über das Plattformwort, aus dem
      // hier vorher `platform` gelesen wurde.
      log.info(
        `[Classifier] Content-creation agent (${state.agentConfig.identifier}) → examples (Social-Auftrag)`
      );
      return {
        intent: 'examples',
        secondaryIntent: null,
        searchSources: [],
        searchQuery: extractSearchTopic(userContent) || userContent,
        detectedFilters: null,
        reasoning: `Agent ${state.agentConfig.identifier} requires example grounding for content creation`,
        hasTemporal: temporal.hasTemporal,
        complexity,
        classificationTimeMs: Date.now() - startTime,
      };
    }
  }

  return null;
}

// Sharepic agent is single-purpose: selecting it means the user wants a
// sharepic. Bare topic prompts ("zur Verkehrswende") carry no sharepic
// keyword, so the heuristic would route them to `direct` and never reach
// the sharepic intent handler. Force the `sharepic` intent here — except for
// obvious meta/help questions about the assistant itself, which should
// still get a normal answer. Image attachments already returned `direct`
// above (vision), so they never reach this branch.
export function followSharepicAgent(facts: TurnFacts): TierDecision | null {
  const { state, startTime, userContent, temporal, complexity } = facts;
  const isSharepicAgent = state.agentConfig.identifier === 'gruenerator-sharepic';
  if (isSharepicAgent && userContent.length >= 10 && !looksLikeMetaQuestion(userContent)) {
    log.info(
      `[Classifier] Sharepic agent (${state.agentConfig.identifier}) active → forcing sharepic intent`
    );
    return {
      intent: 'sharepic',
      searchSources: [],
      searchQuery: null,
      detectedFilters: null,
      reasoning: 'Sharepic agent selected — routing to sharepic generation',
      hasTemporal: temporal.hasTemporal,
      complexity,
      classificationTimeMs: Date.now() - startTime,
    };
  }

  return null;
}

// Bundestag agent is a dedicated DIP research assistant: selecting it means
// the user wants Bundestag document/speech research. enabledTools only gates
// which tools are allowed, it does not force the intent, so bare topic
// prompts otherwise fall through to `direct` and never reach the bundestag
// search branch. Force it here — except obvious meta/help questions. de-AT
// never reaches this (agent is de-DE only; downgrade guard above also covers it).
// Its recipe `@bundestagsrecherche` stands in front of the agent since
// 11/2026 (#6122) and forces the same, found by owner rather than by name.
// It is a method recipe, so it rides in `methodSkillMentions`, not in
// `activeSkillMention` (`partitionTurnRecipes`).
export function followBundestagAgent(facts: TurnFacts): TierDecision | null {
  const { state, startTime, userContent, temporal, complexity } = facts;
  const isBundestagAgent =
    state.agentConfig.identifier === 'gruenerator-bundestag' ||
    [state.activeSkillMention, ...(state.methodSkillMentions ?? [])].some(
      (mention) => mention != null && resolveSkillMention(mention) === 'gruenerator-bundestag'
    );
  if (
    isBundestagAgent &&
    state.userLocale !== 'de-AT' &&
    userContent.length >= 10 &&
    !looksLikeMetaQuestion(userContent)
  ) {
    log.info(
      `[Classifier] Bundestag research (agent ${state.agentConfig.identifier}, Rezept ${state.agentConfig.identifier === 'gruenerator-bundestag' ? '-' : 'bundestagsrecherche'}) → forcing bundestag intent`
    );
    return {
      intent: 'bundestag',
      searchSources: [],
      searchQuery: extractSearchTopic(userContent) || userContent,
      detectedFilters: null,
      reasoning: 'Bundestag agent selected — routing to DIP research',
      hasTemporal: temporal.hasTemporal,
      complexity,
      classificationTimeMs: Date.now() - startTime,
    };
  }

  return null;
}

// EXPERIMENTAL per-server MCP prose routing: when the user names one of their
// connected external services alongside an action ("erstelle eine Brevo-
// Kampagne"), scope the tool-loop to that server — without needing an explicit
// @-mention. Conservative by construction: only connected servers are known,
// and only a name + action verb fires (see matchMcpServerByName). Runs before
// the social-post block so "Brevo-Kampagne" isn't misrouted to social_post.
// Gate the DB/cache lookup behind the cheap action-verb regex so the
// overwhelmingly common no-action message never touches the servers table.
export async function callNamedConnector(facts: TurnFacts): Promise<TierDecision | null> {
  const { state, startTime, userContent, temporal, complexity } = facts;
  const mcpUserId = state.agentConfig?.userId;
  if (mcpUserId && userContent.length >= 8 && MCP_ACTION_PATTERN.test(userContent)) {
    const servers = await McpServerRegistry.getClassifierContext(mcpUserId).catch(
      (err: unknown) => {
        // Was a bare noop: a registry outage made every connector invisible,
        // so "erstelle eine Brevo-Kampagne" quietly became a chat answer.
        log.warn(`[Classifier] MCP registry lookup failed: ${err}`);
        return [];
      }
    );
    const scopedServerId = matchMcpServerByName(userContent, servers);
    if (scopedServerId) {
      // `agentic` + Scope statt des stillgelegten `mcp` (#4043): Schleife,
      // Montage und Werkzeug-Hinweis hängen am Scope.
      log.info('[Classifier] MCP prose routing → agentic + scope', { scope: scopedServerId });
      return {
        intent: 'agentic',
        mcpServerScope: scopedServerId,
        searchSources: [],
        searchQuery: null,
        detectedFilters: null,
        reasoning: 'Connected MCP service named with an action — routing to tool loop',
        hasTemporal: temporal.hasTemporal,
        complexity,
        classificationTimeMs: Date.now() - startTime,
      };
    }
  }

  return null;
}

// Social post creation — for ALL users, not just content-creation agents.
// Requires a bare noun-phrase shape ("Instagram-Post zu Tempo 30",
// ^-anchored, so valid even before a long paste) or a creation verb NEAR a
// social noun in a short message — "schreibe eine Produktvorstellung …
// [Paste erwähnt Instagram]" must not pair the instruction's verb with a
// noun inside pasted material. Questions and example-browsing never create.
// A sharepic-only ask ("Sharepic für Instagram" — sharepic word, no post
// noun) is deferred to the sharepic route. PM prompts keep their own routes
// (handled above for agents, LLM tier otherwise).
export function writeSocialPost(facts: TurnFacts): TierDecision | null {
  const { startTime, userContent, temporal, complexity, isLongPaste } = facts;
  // Quoted spans are reported speech; a negated noun ("mach keinen Post daraus")
  // must not create.
  const ucStripped = stripQuotedSpans(userContent);
  const looksLikeSocialCreation =
    SOCIAL_NOUN_PATTERN.test(ucStripped) &&
    !PM_NOUN_PATTERN.test(ucStripped) &&
    !SOCIAL_META_QUESTION_PATTERN.test(ucStripped) &&
    !looksLikeMetaQuestion(userContent) &&
    !isNegatedArtifactRequest(ucStripped, SOCIAL_NOUN_PATTERN) &&
    (SOCIAL_BARE_NOUN_PATTERN.test(ucStripped) ||
      (!isLongPaste && nounNearCreateVerb(ucStripped, SOCIAL_NOUN_PATTERN)));
  if (looksLikeSocialCreation && userContent.length >= 10) {
    if (hasExplicitSharepicWord(userContent) && !POST_NOUN_PATTERN.test(userContent)) {
      // "Sharepic für Instagram" — a sharepic ask that merely names a
      // platform. Defer to the sharepic route.
      //
      // Der zweite Halbsatz von früher („Post mit Sharepic" bleibt hier, weil
      // social_post die Sharepic-Hälfte selbst trägt) ist mit dem Verdikt weg:
      // ein Post-Auftrag ist jetzt ein Schreibauftrag, kein Artefakt-Auftrag.
      // „Post MIT Sharepic" nennt das Post-Nomen und fällt deshalb weiter in
      // den Zweig darunter — es wird zum Text, und das Sharepic bestellt man
      // im nächsten Turn (oder direkt mit „Sharepic zu …").
      log.info('[Classifier] Sharepic-only ask with a platform hint — deferring');
    } else {
      // Das Gitter bleibt, das Verdikt wechselt. Ein Social-Post ist eine
      // TEXTSORTE, keine Artefaktart: `produktion` ist der Einzeldurchlauf,
      // auf dem das Rezept per @-Erwähnung kommt; im Loop wählt das Modell
      // es über `rezept_laden` (korpusgestützt, mit AT-Gabelung, mit
      // angelerntem Stil und mit LV-Vorzug). Die
      // eingebaute Rubrik des alten Zweigs widersprach den Rezepten messbar.
      //
      // Warum der Block überhaupt stehenbleibt, statt die Heuristik machen zu
      // lassen: er ist der Grund, warum ein Schreibauftrag nicht als
      // Beispiel-Stöberei (`examples`, deren Verbliste `schreib` enthält) und
      // nicht als Schleifen-Turn endet. Nur das Etikett war falsch.
      log.info('[Classifier] Social post creation → produktion (Rezept schreibt)');
      return {
        intent: 'produktion',
        searchSources: [],
        searchQuery: extractSearchTopic(userContent) || userContent,
        detectedFilters: null,
        reasoning: 'Social post creation — Rezept auf dem Einzeldurchlauf',
        hasTemporal: temporal.hasTemporal,
        complexity,
        classificationTimeMs: Date.now() - startTime,
      };
    }
  }

  return null;
}
