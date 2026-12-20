/**
 * Einstellungen → KI-Modelle: Standardmodell, je Stufe das Modell und ob sie im
 * Wähler steht, Bildmodell.
 *
 * Nichts hier pflegt eine eigene Liste: die Tiere kommen aus `MODEL_ANIMALS`,
 * die wählbaren Modelle je Stufe aus `TIER_VARIANTS`, die Bildmodelle aus dem
 * Katalog.
 */
import {
  AUTO_MODEL_ID,
  MODEL_ANIMALS,
  visibleModelAnimals,
  type SelectedModel,
} from '@gruenerator/chat';
import { ApiError, getContractsClient } from '@gruenerator/shared/api';
import {
  IMAGE_MODELS,
  TIER_VARIANTS,
  hasTierVariants,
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

const IMAGE_KEY = ['image-model-preference'];

async function fetchImageModel(): Promise<ImageModelId> {
  const res = await getContractsClient().imageModelPreference.getPreference();
  if (res.status !== 200) throw new ApiError(res.status, 'Bildmodell konnte nicht geladen werden');
  return res.body.defaultImageModel;
}

export function prefetch(queryClient: QueryClient) {
  void queryClient.prefetchQuery({ queryKey: IMAGE_KEY, queryFn: fetchImageModel });
}

export default function ModelsTab() {
  const queryClient = useQueryClient();
  const { preferences, available, enabledModelIds, toggleModel, isSaving } = useModelPreferences();
  const { value: storedDefault } = useUserDefault<'chat', 'defaultModel'>('chat', 'defaultModel');
  const setDefault = useSetUserDefault<'chat', 'defaultModel'>();
  const { value: tierModels } = useUserDefault<'chat', 'tierModels'>('chat', 'tierModels');
  const setTierModels = useSetUserDefault<'chat', 'tierModels'>();

  const imageModel = useQuery({ queryKey: IMAGE_KEY, queryFn: fetchImageModel });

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
    } catch {
      toast.error('Die Auswahl konnte nicht gespeichert werden.');
    }
  };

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
        description="Welches Modell hinter jedem Tier steht und ob es im Chat zur Wahl steht."
      >
        {switchable.map((animal) => {
          const tier = animal.modelId;
          const variants = hasTierVariants(tier) ? TIER_VARIANTS[tier] : null;
          const stored = hasTierVariants(tier) ? tierModels?.[tier] : undefined;
          const picked = variants?.find((v) => v.id === stored) ?? variants?.[0];
          return (
            <SettingsRowLayout
              key={animal.id}
              id={`modelle.stufe.${animal.id}`}
              title={animal.name}
            >
              <div className="flex items-center gap-3">
                {variants && picked && (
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
                <Switch
                  checked={preferences[tier]?.enabled ?? false}
                  disabled={isSaving || !enabledModelIds}
                  onCheckedChange={(checked) => void onToggle(tier as TextModelId, checked)}
                  aria-label={`${animal.name} im Modellwähler zeigen`}
                />
              </div>
            </SettingsRowLayout>
          );
        })}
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
    </div>
  );
}
