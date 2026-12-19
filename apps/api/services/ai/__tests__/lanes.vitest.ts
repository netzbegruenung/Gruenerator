/**
 * The lane registry: which provider and model answer which kind of request.
 */
import { describe, it, expect } from 'vitest';

import {
  GEMMA_31B_ALTERNATE,
  GEMMA_31B_ON_CORTECS,
  GEMMA_31B_ON_MELIOUS_ECO,
  GEMMA_31B_PRIMARY,
} from '../gemmaHosts.js';
import {
  AI_LANES,
  isLaneId,
  laneFallback,
  laneTarget,
  providerForModel,
  resolveLane,
} from '../lanes.js';
import { getDefaultModel } from '../providers.js';
import { BALANCED_ROUTE, SPEED_ROUTE } from '../tierRoutes.js';

import type { LaneId } from '../lanes.js';

const LANE_IDS = Object.keys(AI_LANES) as LaneId[];

/** What a `type` resolves to, with the provider default filled in. */
function route(type: string): { provider: string; model: string } {
  const target = laneTarget(resolveLane(type), {}, {});
  return { provider: target.provider, model: target.model ?? getDefaultModel(target.provider) };
}

describe('the lane table', () => {
  // A verdigado alias under the Mistral provider is a 400 on every request:
  // the provider and the model of a lane have to name the same host.
  it('routes the sharepic lanes to the Balanced route (Gemma 4 `:balanced`)', () => {
    for (const type of [
      'sharepic_dreizeilen',
      'sharepic_zitat',
      'sharepic_zitat_pure',
      'sharepic_headline',
      'sharepic_info',
      'sharepic_veranstaltung',
      'sharepic_simple',
      'sharepic_slider',
    ]) {
      expect(route(type), type).toEqual({
        provider: BALANCED_ROUTE.provider,
        model: BALANCED_ROUTE.model,
      });
      // `:speed` behind `:balanced` stays in the chain although both are Melious.
      expect(laneFallback(type as LaneId), type).toEqual(BALANCED_ROUTE.fallback);
    }
  });

  it('routes the structured-creation lanes to the Speed route (Mistral 5 Nano)', () => {
    for (const type of [
      'board_generation',
      'canvas_ai_suggest',
      'editor_ops_board',
      'editor_ops_sheet',
      'editor_ops_presentation',
      'pdf_field_fill',
      'reisekosten_formular',
    ]) {
      expect(route(type), type).toEqual({ provider: 'mistral', model: SPEED_ROUTE.model });
      expect(laneFallback(type as LaneId), type).toEqual(SPEED_ROUTE.fallback);
    }
  });

  // Measured 25.11.2026, see the comment on the row: 10/10 valid on `:eco`, and
  // it streams the tool arguments, which the live build of the preview needs.
  it('routes candidate-site content to Gemma 4 on Melious eco', () => {
    expect(route('website')).toEqual({ provider: 'melious', model: GEMMA_31B_ON_MELIOUS_ECO });
  });

  // Melious answered flyers without an e-mail address with HTTP 503 (9/9), so
  // this row names the Cortecs host instead of following GEMMA_31B_ALTERNATE.
  it('routes the flyer analysis to Gemma 4 on Cortecs, not Melious', () => {
    expect(route('flyer-analysis')).toEqual({
      provider: GEMMA_31B_ON_CORTECS.provider,
      model: GEMMA_31B_ON_CORTECS.model,
    });
    expect(route('flyer-analysis').provider).not.toBe('melious');
  });

  it('has a row for the flyer analysis', () => {
    expect(isLaneId('flyer-analysis')).toBe(true);
  });

  // Gemma 4 calls the artefact tools reliably (Mistral Medium wrote them as
  // prose); since 19.11.2026 on the Gemma primary instead of GreenPT, which ran
  // out the 60 s budget 3 of 3 times (#5842).
  // `documentation/scripts/generate-models.mjs` reads this row.
  it('routes artifact generation to Gemma 4 on its primary host, not GreenPT', () => {
    expect(route('doc_generation')).toEqual({
      provider: GEMMA_31B_PRIMARY.provider,
      model: GEMMA_31B_PRIMARY.model,
    });
    expect(route('doc_generation').provider).not.toBe('greenpt');
  });

  it('routes finished texts to Gemma 4 on its primary host, with the model named', () => {
    for (const type of [
      'antrag',
      'antrag_simple',
      'kleine_anfrage',
      'grosse_anfrage',
      'universal',
      'leichte_sprache',
      'custom_prompt',
      'protokoll',
      'rede',
      'wahlprogramm',
      'buergeranfragen',
      'social',
      'social_post_edit',
      'subtitler_social',
    ]) {
      expect(route(type), type).toEqual({
        provider: GEMMA_31B_PRIMARY.provider,
        model: GEMMA_31B_PRIMARY.model,
      });
      expect(route(type).model, type).not.toMatch(/qwen/);
    }
  });

  it('leaves non-creation traffic on its own lanes', () => {
    // Die Helfer-Zeilen fahren die Stufe `standard`, also die Route „Speed" —
    // dieselbe Route wie die Erstell-Lanes ohne Gemma-Sharepics.
    expect(route('image_picker')).toEqual({
      provider: SPEED_ROUTE.provider,
      model: SPEED_ROUTE.model,
    });
    expect(route('image_picker').model).toBe('mistral-5-nano');
  });

  it('answers types without a row on the default lane', () => {
    expect(route('text_adjustment').model).toBe('mistral-5-nano');
    expect(route('chat_quality_gate').model).toBe('mistral-5-nano');
    expect(route('no_such_type')).toEqual({ provider: 'mistral', model: 'mistral-5-nano' });
  });

  it('lets a caller-named model win', () => {
    expect(laneTarget('doc_generation', { model: 'mistral-medium-2604' }, {}).model).toBe(
      'mistral-medium-2604'
    );
  });

  it('lets MAIN_LLM_OVERRIDE win over every row', () => {
    // Llama hat seit der Regolo-Abschaltung keinen eigenen Host mehr → Standard.
    expect(
      laneTarget('sharepic_zitat', {}, { MAIN_LLM_OVERRIDE: 'Llama-3.3-70B-Instruct' })
    ).toEqual({ provider: 'mistral', model: 'Llama-3.3-70B-Instruct' });
  });

  it('never pairs a model with another host', () => {
    for (const lane of LANE_IDS) {
      const { provider, model } = route(lane);
      if (provider === 'mistral') expect(model, lane).not.toMatch(/verdigado/);
      if (provider === 'litellm') expect(model, lane).not.toMatch(/^mistral-(medium|large|small)-/);
    }
  });
});

describe('resolveLane', () => {
  it('recognises a known type', () => {
    expect(resolveLane('sharepic_zitat')).toBe('sharepic_zitat');
  });

  it('sends an unknown type to the default lane', () => {
    expect(resolveLane('etwas_neues')).toBe('default');
  });
});

describe('providerForModel', () => {
  it.each([
    ['mistral-medium-2604', 'mistral'],
    ['mistral-large-latest', 'mistral'],
    // `litellm` bis zum 29.08.2026 — der Host ist stillgelegt
    // (services/ai/litellmRetired.ts), MAIN_LLM_OVERRIDE zeigt jetzt auf Cortecs.
    ['gpt-oss-120b', 'cortecs'],
    ['gemma-4-31b-it', 'cortecs'],
    ['gemma-4-26b-a4b-it', 'cortecs'],
    ['Llama-3.3-70B-Instruct', 'mistral'],
    ['', 'mistral'],
  ])('%s → %s', (model, provider) => {
    expect(providerForModel(model)).toBe(provider);
  });
});

const providersOf = (chain: readonly { provider: string }[]): string[] =>
  chain.map((stage) => stage.provider);

describe('laneFallback', () => {
  it('never lists the lane its own primary', () => {
    for (const lane of LANE_IDS) {
      const row: { provider: string; model: string | null } = AI_LANES[lane];
      // A row with its own chain (the routes in tierRoutes.ts) may name another
      // flavor of the same provider — Balanced runs `:speed` behind `:balanced`
      // on purpose (other upstream) — but never its own target again.
      expect(
        laneFallback(lane).filter((s) => s.provider === row.provider && s.model === row.model),
        lane
      ).toEqual([]);
    }
  });

  it('keeps the provider filter on the generic chain', () => {
    for (const lane of LANE_IDS) {
      if ('fallback' in AI_LANES[lane]) continue;
      expect(providersOf(laneFallback(lane)), lane).not.toContain(AI_LANES[lane].provider);
    }
  });

  it('drops the primary from the chain and keeps the rest in order', () => {
    // Short creative German is what Mistral is best at, so sharepics try it
    // first; everything else leads with the Gemma 4 primary (gemmaHosts.ts).
    const gemma = GEMMA_31B_PRIMARY.provider;
    expect(laneFallback('sharepic_zitat')[0]?.provider).toBe(gemma); // mistral is primary, so dropped
    expect(laneFallback('default')[0]?.provider).toBe(gemma); // mistral is primary, so dropped
    // image_picker runs on the `standard` stage, the Speed route since
    // 18.12.2026 — and carries its chain: Gemma `:speed` first.
    expect(laneFallback('image_picker')).toEqual(SPEED_ROUTE.fallback);
  });

  it('leaves the creation families the second Gemma host, then Mistral', () => {
    // Finished texts run on Gemma 4, structured creation on Mistral.
    //
    // Der erste Ausweich ist der ZWEITE Host derselben Gewichte
    // (GEMMA_31B_ALTERNATE, seit 28.10.2026 Cortecs). Der Primär steht in der
    // Kette, taucht hier aber NICHT auf: `laneFallback` filtert ihn heraus.
    const chain = [
      { provider: GEMMA_31B_ALTERNATE.provider, model: GEMMA_31B_ALTERNATE.model },
      { provider: 'mistral', model: 'mistral-5-nano' },
    ];
    expect(laneFallback('antrag')).toEqual(chain);
    expect(laneFallback('social')).toEqual(chain);
  });

  it('gives the artefact lane the second Gemma host, then Mistral', () => {
    // `doc_generation` liegt auf dem Gemma-Primär; der fällt aus der Kette.
    expect(laneFallback('doc_generation')).toEqual([
      { provider: GEMMA_31B_ALTERNATE.provider, model: GEMMA_31B_ALTERNATE.model },
      { provider: 'mistral', model: 'mistral-5-nano' },
    ]);
    // Die beiden Hosts sind zwei Vertragspartner, nicht einer zweimal.
    expect(GEMMA_31B_PRIMARY.provider).not.toBe(GEMMA_31B_ALTERNATE.provider);
  });

  /**
   * #3064: ein Ausweichglied antwortete bis 12/2026 auf dem EIGENEN
   * Standardmodell seines Anbieters (seitdem nennt jede Stufe ihr Modell). Für
   * `litellm` war das `verdigado-pro` = gpt-oss, ein Denkmodell — jede Lane mit
   * kleinem Ausgabebudget, die bis dorthin durchfiel, bekam eine Vorrede statt
   * einer Antwort. Kein Ausweichort darf ein Modell sein, das die Anfrage nicht
   * beantworten kann.
   */
  it('lists no retired host in any chain', () => {
    for (const lane of LANE_IDS) {
      expect(providersOf(laneFallback(lane)), lane).not.toContain('litellm');
    }
  });
});
