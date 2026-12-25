'use client';

import { useIsMobile } from '@gruenerator/ui';
import { memo, useEffect, useMemo } from 'react';

import { useModelPreferencesContext } from '../../context/ModelPreferencesContext';
import { visibleComposerModels } from '../../lib/composerControls';
import { animalForModel, visibleModelAnimals } from '../../lib/modelAnimals';
import { reasoningForModel } from '../../lib/reasoningLevels';
import { AUTO_MODEL_ID } from '../../lib/resolveAutoModel';
import { useScopedSelectedModel, useScopedSetSelectedModel } from '../../lib/useScopedAgentState';

import { AnimalMenu } from './modelAnimals/AnimalMenu';
import { AnimalSheet } from './modelAnimals/AnimalSheet';
import { type AnimalPickerProps } from './modelAnimals/types';
import './animalModelPicker.css';

/**
 * Modellauswahl mit Tieren und „Nachdenken“. Ein Tier ist eine Lane; die Wahl
 * schreibt `selectedModel`. Die Stufe gehört zum Modell und liegt im Konto,
 * derselbe Wert wie unter Einstellungen → KI-Modelle; der Server liest sie dort.
 */
export const AnimalModelPicker = memo(function AnimalModelPicker() {
  const isMobile = useIsMobile();
  const { enabledModelIds, reasoningSettings } = useModelPreferencesContext();
  const visibleModelIds = useMemo(
    () => new Set<string>(visibleComposerModels(enabledModelIds).map((m) => m.id)),
    [enabledModelIds]
  );
  const choices = useMemo(() => visibleModelAnimals(visibleModelIds), [visibleModelIds]);
  const selectedModel = useScopedSelectedModel();
  const setSelectedModel = useScopedSetSelectedModel();
  const current = animalForModel(choices, selectedModel);

  // Eine Lane, die nicht mehr sichtbar ist (Panda entzogen, in den Einstellungen
  // abgeschaltet), fällt auf Ausgewogen.
  useEffect(() => {
    if (selectedModel !== AUTO_MODEL_ID && !visibleModelIds.has(selectedModel)) {
      setSelectedModel(AUTO_MODEL_ID);
    }
  }, [selectedModel, visibleModelIds, setSelectedModel]);

  let reasoning: AnimalPickerProps['reasoning'] = null;
  if (reasoningSettings) {
    const { key, level, levels } = reasoningForModel(current.modelId, reasoningSettings);
    reasoning = { level, levels, onChange: (next) => reasoningSettings.save(key, next.value) };
  }

  const Picker = isMobile ? AnimalSheet : AnimalMenu;
  return (
    <Picker
      choices={choices}
      current={current}
      onPick={(animal) => setSelectedModel(animal.modelId)}
      reasoning={reasoning}
    />
  );
});
