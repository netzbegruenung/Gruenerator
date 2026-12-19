/**
 * Einstellungen → KI-Modelle: Standardmodell, Tiere im Wähler, Bildmodell und
 * die Übersicht, wohin Eingaben gehen.
 *
 * Nichts hier pflegt eine eigene Liste: die Tiere kommen aus `MODEL_ANIMALS`,
 * die Bildmodelle aus dem Katalog, und welche Anbieter wofür rechnen, liefert
 * der Server aus seinen Routing-Tabellen (`GET /api/auth/profile/model-routing`).
 */
import {
  AUTO_MODEL_ID,
  MODEL_ANIMALS,
  visibleModelAnimals,
  type ModelAnimal,
  type SelectedModel,
} from '@gruenerator/chat';
import {
  type AiRoutingFeatureId,
  type AiRoutingStep,
  type ModelRoutingResponse,
} from '@gruenerator/contracts';
import { ApiError, getContractsClient } from '@gruenerator/shared/api';
import {
  IMAGE_MODELS,
  TEXT_MODEL_BY_ID,
  type ImageModelId,
  type TextModelId,
} from '@gruenerator/shared/models';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  toast,
} from '@gruenerator/ui';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import SettingsRow, { SettingsRowLayout } from '../components/SettingsRow';
import SettingsSection from '../components/SettingsSection';

import { useModelPreferences } from '@/features/models/hooks/useModelPreferences';
import { useSetUserDefault, useUserDefault } from '@/features/user-defaults/userDefaultsQueries';
import { providerLabel } from '@/utils/usageFormat';

const ROUTING_KEY = ['model-routing'];
const IMAGE_KEY = ['image-model-preference'];

const FEATURE_LABELS: Record<AiRoutingFeatureId, string> = {
  notebook: 'Notebook-Antworten',
  dokumente: 'Dokumente, Tabellen, Präsentationen',
  boards: 'Boards',
  sharepics: 'Sharepics',
  explainables: 'Explainables',
  podcasts: 'Podcasts',
  transkription: 'Transkription',
  websuche: 'Websuche',
  reranking: 'Sortierung der Suchtreffer',
  bilder: 'Bilder',
};

async function fetchRouting(): Promise<ModelRoutingResponse> {
  const res = await getContractsClient().modelPreferences.getRouting();
  if (res.status !== 200) throw new ApiError(res.status, 'Routing konnte nicht geladen werden');
  return res.body;
}

async function fetchImageModel(): Promise<ImageModelId> {
  const res = await getContractsClient().imageModelPreference.getPreference();
  if (res.status !== 200) throw new ApiError(res.status, 'Bildmodell konnte nicht geladen werden');
  return res.body.defaultImageModel;
}

export function prefetch(queryClient: QueryClient) {
  void queryClient.prefetchQuery({ queryKey: ROUTING_KEY, queryFn: fetchRouting });
  void queryClient.prefetchQuery({ queryKey: IMAGE_KEY, queryFn: fetchImageModel });
}

function tierLabel(modelId: string): string {
  if (modelId === AUTO_MODEL_ID) return 'Ausgewogen';
  return MODEL_ANIMALS.find((a) => a.modelId === modelId)?.name ?? modelId;
}

function StepChain({ steps }: { steps: AiRoutingStep[] }) {
  if (steps.length === 0) {
    return <span className="text-xs text-grey-500 dark:text-grey-400">auf dieser Instanz aus</span>;
  }
  return (
    <ol className="m-0 flex list-none flex-col items-end gap-0.5 p-0 text-right text-xs">
      {steps.map((step, i) => (
        <li
          key={`${step.provider}/${step.model ?? ''}`}
          className="text-grey-700 dark:text-grey-300"
        >
          {i > 0 && <span className="text-grey-500 dark:text-grey-400">sonst </span>}
          <span className="font-medium text-foreground">{providerLabel(step.provider)}</span>
          {step.model && (
            <span className="ml-1 font-mono text-[11px] text-grey-500 dark:text-grey-400">
              {step.model}
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}

function animalDescription(animal: ModelAnimal): string {
  if (animal.modelId === AUTO_MODEL_ID) return 'Wählt je Aufgabe, antwortet meist mit Gemma 4';
  const option = TEXT_MODEL_BY_ID[animal.modelId as TextModelId];
  return option ? `${option.description} · ${providerLabel(option.provider)}` : '';
}

export default function ModelsTab() {
  const queryClient = useQueryClient();
  const { preferences, available, enabledModelIds, toggleModel, isSaving } = useModelPreferences();
  const { value: storedDefault } = useUserDefault<'chat', 'defaultModel'>('chat', 'defaultModel');
  const setDefault = useSetUserDefault<'chat', 'defaultModel'>();

  const routing = useQuery({ queryKey: ROUTING_KEY, queryFn: fetchRouting });
  const imageModel = useQuery({ queryKey: IMAGE_KEY, queryFn: fetchImageModel });

  const setImageModel = useMutation({
    mutationFn: async (modelId: ImageModelId) => {
      const res = await getContractsClient().imageModelPreference.updatePreference({
        body: { modelId },
      });
      if (res.status !== 200) throw new ApiError(res.status, 'Bildmodell nicht gespeichert');
      return res.body.defaultImageModel;
    },
    onSuccess: (modelId) => {
      queryClient.setQueryData(IMAGE_KEY, modelId);
      void queryClient.invalidateQueries({ queryKey: ROUTING_KEY });
    },
    onError: () => toast.error('Das Bildmodell konnte nicht gespeichert werden.'),
  });

  const visibleIds = useMemo(
    () => new Set<string>(enabledModelIds ? [...enabledModelIds] : []),
    [enabledModelIds]
  );
  const pickerAnimals = visibleModelAnimals(visibleIds);
  // Schaltbar ist jede Lane, die dieses Konto nutzen darf; Ausgewogen nicht.
  const switchable = MODEL_ANIMALS.filter(
    (a) => a.modelId !== AUTO_MODEL_ID && available.has(a.modelId as TextModelId)
  );

  const defaultModel: SelectedModel =
    storedDefault && pickerAnimals.some((a) => a.modelId === storedDefault)
      ? storedDefault
      : AUTO_MODEL_ID;

  const onToggle = async (modelId: TextModelId, enabled: boolean) => {
    try {
      await toggleModel(modelId, enabled);
      void queryClient.invalidateQueries({ queryKey: ROUTING_KEY });
    } catch {
      toast.error('Die Auswahl konnte nicht gespeichert werden.');
    }
  };

  return (
    <div className="flex flex-col gap-8">
      <SettingsSection title="Chat">
        <SettingsRow id="modelle.standard">
          <Select
            value={defaultModel}
            onValueChange={(value) =>
              setDefault.mutate(
                {
                  generator: 'chat',
                  key: 'defaultModel',
                  value: value === AUTO_MODEL_ID ? null : (value as SelectedModel),
                },
                {
                  onError: () => toast.error('Das Standardmodell konnte nicht gespeichert werden.'),
                }
              )
            }
          >
            <SelectTrigger size="sm" aria-label="Standardmodell">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {pickerAnimals.map((a) => (
                <SelectItem key={a.id} value={a.modelId}>
                  {a.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </SettingsRow>
      </SettingsSection>

      <SettingsSection
        title="Im Modellwähler"
        description="Ausgeblendete Tiere stehen im Chat nicht mehr zur Wahl. Ausgewogen bleibt immer."
      >
        {switchable.map((animal) => (
          <SettingsRowLayout
            key={animal.id}
            id={`modelle.waehler.${animal.id}`}
            title={animal.name}
            description={animalDescription(animal)}
          >
            <Switch
              checked={preferences[animal.modelId]?.enabled ?? false}
              disabled={isSaving || !enabledModelIds}
              onCheckedChange={(checked) => void onToggle(animal.modelId as TextModelId, checked)}
              aria-label={`${animal.name} im Modellwähler zeigen`}
            />
          </SettingsRowLayout>
        ))}
      </SettingsSection>

      <SettingsSection title="Bilder">
        <SettingsRow id="modelle.bilder">
          <Select
            value={imageModel.data}
            disabled={!imageModel.data || setImageModel.isPending}
            onValueChange={(value) => setImageModel.mutate(value as ImageModelId)}
          >
            <SelectTrigger size="sm" aria-label="Bildmodell">
              <SelectValue placeholder="Lädt …" />
            </SelectTrigger>
            <SelectContent>
              {IMAGE_MODELS.map((m) => (
                <SelectItem key={m.id} value={m.id}>
                  {m.name} · {m.description}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </SettingsRow>
      </SettingsSection>

      <SettingsSection
        title="Wohin deine Eingaben gehen"
        description={
          <>
            Welcher Anbieter für dich rechnet, und wer einspringt, wenn er ausfällt. Die Liste kommt
            direkt aus dem Routing des Servers. Sitz und Verarbeitungsort der Anbieter stehen in der{' '}
            <a href="/datenschutz" className="underline">
              Datenschutzerklärung
            </a>
            .
          </>
        }
      >
        {routing.isError && (
          <p className="m-0 py-3 text-sm text-red-700 dark:text-red-300">
            Die Übersicht konnte nicht geladen werden.
          </p>
        )}
        {/* Nur Stufen mit Tier: eine Lane ohne (etwa `gruenerator-medium`) steht im Wähler nicht. */}
        {routing.data?.tiers
          .filter((t) => MODEL_ANIMALS.some((a) => a.modelId === t.modelId))
          .map((t) => (
            <SettingsRowLayout key={`tier-${t.modelId}`} title={`Chat: ${tierLabel(t.modelId)}`}>
              <StepChain steps={t.steps} />
            </SettingsRowLayout>
          ))}
        {routing.data?.features.map((f) => (
          <SettingsRowLayout key={`feature-${f.id}`} title={FEATURE_LABELS[f.id]}>
            <StepChain steps={f.steps} />
          </SettingsRowLayout>
        ))}
      </SettingsSection>
    </div>
  );
}
