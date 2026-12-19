/**
 * Wohin die Eingaben einer Person gehen — abgeleitet, nicht gepflegt.
 *
 * Jede Kette hier kommt aus der Tabelle, die auch das Routing liest: die
 * Stufen des Modellwählers aus `AVAILABLE_MODELS` + `loopLaneTargets`, die
 * Funktionen aus `AI_LANES` + `laneFallback`, Transkription, Websuche,
 * Reranking und Bilder aus ihren eigenen Ketten. Wer dort etwas umstellt,
 * ändert diese Übersicht mit. Ein Anbieter ohne Schlüssel auf dieser Instanz
 * fällt heraus: er bekäme keine Anfrage, also steht er auch nicht da.
 *
 * Läuft im Request-Kontext: die DE-Modellkostenregel (`filterLarge4Stages`,
 * `laneTarget`) gilt hier genauso wie im echten Aufruf.
 */
import {
  type AiRoutingFeatureId,
  type AiRoutingProvider,
  type AiRoutingStep,
  type ModelRoutingResponse,
} from '@gruenerator/contracts';
import {
  IMAGE_MODEL_BY_ID,
  TEXT_MODEL_IDS,
  type ImageModelId,
  type TextModelId,
} from '@gruenerator/shared/models';

import { env } from '../../config/env.js';
import { AUTO_LANE_IDS } from '../../routes/chat/agents/autoPolicy.js';
import { getModelConfig, loopLaneTargets } from '../../routes/chat/agents/providers.js';
import { RERANK_MODEL } from '../search/greenpt/rerank.js';
import { configuredWebSearchEngines } from '../search/web/webSearch.js';
import {
  PINNED as SHAREPIC_DRAFT,
  RESCUE as SHAREPIC_RESCUE,
} from '../sharepicCreator/draftModels.js';
import { GREENPT_STT_MODEL } from '../transcription/greenptListen.js';
import { TRANSCRIPTION_CHAIN } from '../transcription/providerPolicy.js';
import { VOXTRAL_TRANSCRIBE_MODEL } from '../voice/mistralVoiceService.js';

import { laneFallback, laneTarget, type LaneId } from './lanes.js';
import { filterLarge4Stages } from './modelCostPolicy.js';
import { isProviderConfigured } from './providerInstances.js';

import type { ProviderName } from './providers.js';

const FEATURE_LANES = {
  notebook: 'qa_draft',
  dokumente: 'doc_generation',
  boards: 'board_generation',
  explainables: 'explainable',
  podcasts: 'podcast_script',
} as const satisfies Partial<Record<AiRoutingFeatureId, LaneId>>;

function dedupe(steps: readonly AiRoutingStep[]): AiRoutingStep[] {
  const seen = new Set<string>();
  return steps.filter((s) => {
    const key = `${s.provider}\u0000${s.model ?? ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// Der Rückgabetyp ist die Wache: ein neuer `ProviderName`, der im Draht-Enum
// `aiRoutingProviderSchema` fehlt, bricht hier den Typcheck.
function configuredText(
  steps: readonly { provider: string; model: string | null }[]
): AiRoutingStep[] {
  return dedupe(
    steps
      .filter((s) => isProviderConfigured(s.provider))
      .map((s) => ({ provider: s.provider as ProviderName, model: s.model }))
  );
}

function laneSteps(lane: LaneId): AiRoutingStep[] {
  return configuredText([laneTarget(lane), ...laneFallback(lane)]);
}

function tierSteps(modelId: TextModelId | (typeof AUTO_LANE_IDS)[number]): AiRoutingStep[] {
  const config = getModelConfig(modelId);
  if (!config) return [];
  return configuredText(loopLaneTargets(config.provider, config.model));
}

function imageSteps(imageModel: ImageModelId): AiRoutingStep[] {
  const option = IMAGE_MODEL_BY_ID[imageModel];
  const provider: AiRoutingProvider = option.backend === 'melious' ? 'melious' : 'bfl';
  const configured = provider === 'melious' ? isProviderConfigured('melious') : !!env.BFL_API_KEY;
  // Ohne Emoji und Stern davor: das ist Dekoration der Auswahlliste.
  return configured ? [{ provider, model: option.name.replace(/^[^\p{L}]+/u, '') }] : [];
}

export function buildRoutingOverview(input: {
  /** Die Stufen, die das Konto sehen darf (Modell-Präferenzen samt Freischaltungen). */
  visibleModelIds: ReadonlySet<TextModelId>;
  imageModel: ImageModelId;
}): ModelRoutingResponse {
  const tiers: ModelRoutingResponse['tiers'] = [
    // „Ausgewogen" wählt je Aufgabe zwischen den Auto-Lanes.
    { modelId: 'auto', steps: dedupe(AUTO_LANE_IDS.flatMap((id) => tierSteps(id))) },
    ...TEXT_MODEL_IDS.filter((id) => input.visibleModelIds.has(id)).map((modelId) => ({
      modelId,
      steps: tierSteps(modelId),
    })),
  ];

  const features: ModelRoutingResponse['features'] = [
    ...(Object.entries(FEATURE_LANES) as [AiRoutingFeatureId, LaneId][]).map(([id, lane]) => ({
      id,
      steps: laneSteps(lane),
    })),
    {
      id: 'sharepics',
      steps: configuredText(filterLarge4Stages([SHAREPIC_DRAFT, SHAREPIC_RESCUE])),
    },
    {
      id: 'transkription',
      steps: configuredText(
        TRANSCRIPTION_CHAIN.map((p) =>
          p === 'voxtral'
            ? { provider: 'mistral', model: VOXTRAL_TRANSCRIBE_MODEL }
            : { provider: 'greenpt', model: GREENPT_STT_MODEL }
        )
      ),
    },
    {
      id: 'websuche',
      steps: configuredWebSearchEngines().map((provider) => ({ provider, model: null })),
    },
    {
      id: 'reranking',
      steps:
        env.GREENPT_RERANK_ENABLED && isProviderConfigured('greenpt')
          ? [{ provider: 'greenpt', model: RERANK_MODEL }]
          : [],
    },
    { id: 'bilder', steps: imageSteps(input.imageModel) },
  ];

  return { tiers, features };
}
