/**
 * Einstellungen → KI-Modelle: Standardmodell, je Stufe das Modell und ob sie im
 * Wähler steht, Sharepic-Modell, Bildmodell.
 *
 * Nichts hier pflegt eine eigene Liste: die Tiere kommen aus `MODEL_ANIMALS`,
 * die wählbaren Modelle je Stufe aus `TIER_VARIANTS`, die Sharepic-Modelle aus
 * `SHAREPIC_MODELS`, die Bildmodelle aus dem Katalog.
 */
import {
  AUTO_MODEL_ID,
  MODEL_ANIMALS,
  visibleModelAnimals,
  type SelectedModel,
} from '@gruenerator/chat';
import { type ReasoningPreference } from '@gruenerator/contracts';
import { ApiError, getContractsClient } from '@gruenerator/shared/api';
import {
  IMAGE_MODELS,
  SHAREPIC_MODELS,
  TIER_VARIANTS,
  hasTierVariants,
  sharepicModelFor,
  type ImageModelId,
  type SharepicModelId,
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
import { Fragment, useMemo } from 'react';

import SettingsRow, { SettingsRowLayout } from '../components/SettingsRow';
import SettingsSection from '../components/SettingsSection';

import { ImageTransparencyPill, ModelGradeGrid, type GradedModel } from './ModelGradeGrid';

import { useModelPreferences } from '@/features/models/hooks/useModelPreferences';
import { useSetUserDefault, useUserDefault } from '@/features/user-defaults/userDefaultsQueries';

const IMAGE_KEY = ['image-model-preference'];

/** Die Drahtwerte sind F0 (`reasoningPreferenceSchema`), die Beschriftung nicht. */
const REASONING_OPTIONS: { value: ReasoningPreference; label: string }[] = [
  { value: 'auto', label: 'Automatisch' },
  { value: 'on', label: 'Gründlich' },
  { value: 'off', label: 'Schnell' },
];
const SITES_KEY = ['model-sites'];

async function fetchSites() {
  const res = await getContractsClient().modelPreferences.getSites();
  if (res.status !== 200) throw new ApiError(res.status, 'Standorte konnten nicht geladen werden');
  return res.body;
}

async function fetchImageModel(): Promise<ImageModelId> {
  const res = await getContractsClient().imageModelPreference.getPreference();
  if (res.status !== 200) throw new ApiError(res.status, 'Bildmodell konnte nicht geladen werden');
  return res.body.defaultImageModel;
}

export function prefetch(queryClient: QueryClient) {
  void queryClient.prefetchQuery({ queryKey: IMAGE_KEY, queryFn: fetchImageModel });
  void queryClient.prefetchQuery({ queryKey: SITES_KEY, queryFn: fetchSites });
}

export default function ModelsTab() {
  const queryClient = useQueryClient();
  const { preferences, available, enabledModelIds, toggleModel, isSaving } = useModelPreferences();
  const { value: storedDefault } = useUserDefault<'chat', 'defaultModel'>('chat', 'defaultModel');
  const setDefault = useSetUserDefault<'chat', 'defaultModel'>();
  const { value: reasoning } = useUserDefault<'chat', 'reasoning'>('chat', 'reasoning');
  const setReasoning = useSetUserDefault<'chat', 'reasoning'>();
  const { value: tierModels } = useUserDefault<'chat', 'tierModels'>('chat', 'tierModels');
  const setTierModels = useSetUserDefault<'chat', 'tierModels'>();

  const { value: sharepicModel } = useUserDefault<'sharepic', 'model'>('sharepic', 'model');
  const setSharepicModel = useSetUserDefault<'sharepic', 'model'>();

  const imageModel = useQuery({ queryKey: IMAGE_KEY, queryFn: fetchImageModel });
  const sites = useQuery({ queryKey: SITES_KEY, queryFn: fetchSites, staleTime: 10 * 60 * 1000 });

  const setImageModel = useMutation({
    mutationFn: async (modelId: ImageModelId) => {
      const res = await getContractsClient().imageModelPreference.updatePreference({
        body: { modelId },
      });
      if (res.status !== 200) throw new ApiError(res.status, 'Bildmodell nicht gespeichert');
      return res.body.defaultImageModel;
    },
    onSuccess: (modelId) => queryClient.setQueryData(IMAGE_KEY, modelId),
    onError: () => toast.error('Das Bildmodell konnte nicht gespeichert werden.'),
  });

  const visibleIds = useMemo(
    () => new Set<string>(enabledModelIds ? [...enabledModelIds] : []),
    [enabledModelIds]
  );
  const pickerAnimals = visibleModelAnimals(visibleIds);
  // Jede Lane, die dieses Konto nutzen darf, dazu Ausgewogen (immer sichtbar,
  // ohne Schalter): es antwortet auf `gruenerator-medium`.
  const tierRows = MODEL_ANIMALS.filter(
    (a) => a.modelId === AUTO_MODEL_ID || available.has(a.modelId as TextModelId)
  );

  const defaultModel: SelectedModel =
    storedDefault && pickerAnimals.some((a) => a.modelId === storedDefault)
      ? storedDefault
      : AUTO_MODEL_ID;

  const onToggle = async (modelId: TextModelId, enabled: boolean) => {
    try {
      await toggleModel(modelId, enabled);
    } catch {
      toast.error('Die Auswahl konnte nicht gespeichert werden.');
    }
  };

  // Je wählbarem Modell eine Karte; dasselbe Modell unter zwei Stufen nur einmal.
  const gradedModels = useMemo<GradedModel[]>(() => {
    const data = sites.data;
    if (!data) return [];
    const seen = new Set<string>();
    return data.models.flatMap((m) => {
      const variant = hasTierVariants(m.tier)
        ? TIER_VARIANTS[m.tier].find((v) => v.id === m.variant)
        : undefined;
      const provider = data.providers.find((p) => p.id === m.provider);
      if (!variant || !provider || seen.has(variant.name)) return [];
      seen.add(variant.name);
      return [{ key: `${m.tier}:${m.variant}`, name: variant.name, model: m, provider }];
    });
  }, [sites.data]);

  const imageSite = sites.data?.images.find((i) => i.id === imageModel.data);

  const onPickVariant = (tier: string, variantId: string) =>
    setTierModels.mutate(
      { generator: 'chat', key: 'tierModels', value: { ...tierModels, [tier]: variantId } },
      { onError: () => toast.error('Das Modell konnte nicht gespeichert werden.') }
    );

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
        title="Stufen"
        description="Welches Modell hinter jedem Tier steht, ob es vor der Antwort nachdenkt und ob es im Chat zur Wahl steht."
      >
        {tierRows.map((animal) => {
          const isAuto = animal.modelId === AUTO_MODEL_ID;
          const tier: string = isAuto ? 'gruenerator-medium' : animal.modelId;
          const variants = hasTierVariants(tier) ? TIER_VARIANTS[tier] : null;
          const stored = hasTierVariants(tier) ? tierModels?.[tier] : undefined;
          const picked = variants?.find((v) => v.id === stored) ?? variants?.[0];
          // Schlüssel wie `reasoningKeyOf` auf dem Server: je Modell, nicht je Stufe.
          const reasoningKey = picked ? `${tier}:${picked.id}` : tier;
          // Bienenelfe denkt nie (bis an die Frist), Test fährt Bienenelfe.
          const neverThinks = picked?.id === 'bienenelfe' || tier === 'gruenerator-test';
          return (
            <Fragment key={animal.id}>
              <SettingsRowLayout id={`modelle.stufe.${animal.id}`} title={animal.name}>
                <div className="flex items-center gap-3">
                  {variants && picked && variants.length === 1 && (
                    <span className="text-sm text-grey-600 dark:text-grey-300">{picked.name}</span>
                  )}
                  {variants && picked && variants.length > 1 && (
                    <Select
                      value={picked.id}
                      disabled={setTierModels.isPending}
                      onValueChange={(value) => onPickVariant(tier, value)}
                    >
                      <SelectTrigger size="sm" aria-label={`Modell für ${animal.name}`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {variants.map((v) => (
                          <SelectItem key={v.id} value={v.id}>
                            {v.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                  {neverThinks ? (
                    <span className="text-sm text-grey-500 dark:text-grey-400">denkt nie</span>
                  ) : (
                    <Select
                      value={reasoning?.[reasoningKey] ?? 'auto'}
                      onValueChange={(value) =>
                        setReasoning.mutate(
                          {
                            generator: 'chat',
                            key: 'reasoning',
                            value: { ...reasoning, [reasoningKey]: value as ReasoningPreference },
                          },
                          {
                            onError: () =>
                              toast.error(
                                'Die Einstellung zum Nachdenken konnte nicht gespeichert werden.'
                              ),
                          }
                        )
                      }
                    >
                      <SelectTrigger
                        size="sm"
                        aria-label={`Nachdenken für ${picked?.name ?? animal.name}`}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {REASONING_OPTIONS.map((o) => (
                          <SelectItem key={o.value} value={o.value}>
                            {o.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                  {!isAuto && (
                    <Switch
                      checked={preferences[tier as TextModelId]?.enabled ?? false}
                      disabled={isSaving || !enabledModelIds}
                      onCheckedChange={(checked) => void onToggle(tier as TextModelId, checked)}
                      aria-label={`${animal.name} im Modellwähler zeigen`}
                    />
                  )}
                </div>
              </SettingsRowLayout>
            </Fragment>
          );
        })}
      </SettingsSection>

      {sites.data && (
        <SettingsSection
          title="Textmodelle"
          description="Was eine Antwort an CO₂ und Wasser kostet, beste Note zuerst."
        >
          <ModelGradeGrid models={gradedModels} />
        </SettingsSection>
      )}

      <SettingsSection title="Sharepics">
        <SettingsRow id="modelle.sharepics">
          <Select
            value={sharepicModelFor(sharepicModel).id}
            disabled={setSharepicModel.isPending}
            onValueChange={(value) =>
              setSharepicModel.mutate(
                { generator: 'sharepic', key: 'model', value: value as SharepicModelId },
                {
                  onError: () =>
                    toast.error('Das Sharepic-Modell konnte nicht gespeichert werden.'),
                }
              )
            }
          >
            <SelectTrigger size="sm" aria-label="Sharepic-Modell">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SHAREPIC_MODELS.map((m) => (
                <SelectItem key={m.id} value={m.id}>
                  {m.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </SettingsRow>
      </SettingsSection>

      <SettingsSection title="Bildmodelle">
        <SettingsRow id="modelle.bilder">
          <div className="flex items-center gap-3">
            {imageSite && (
              <ImageTransparencyPill provider={imageSite.provider} grade={imageSite.transparency} />
            )}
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
          </div>
        </SettingsRow>
      </SettingsSection>
    </div>
  );
}
