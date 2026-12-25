'use client';

import { useAuiState } from '@assistant-ui/store';
import { type NotebookDepth, type NotebookSourceTier } from '@gruenerator/contracts';
import { useMemo } from 'react';

import {
  NOTEBOOK_COMPOSER_MODES,
  notebookComposerModeDef,
  type MagicIntent,
  type NotebookComposerMode,
  type NotebookComposerModeDef,
} from '../../lib/notebookAnswerMode';
import { type ComposerOption, ComposerOptionPicker } from '../thread/ComposerOptionPicker';
import { GrueneratorComposer } from '../thread/GrueneratorComposer';

import {
  NotebookRecipeChip,
  recipeMentionSections,
  type NotebookRecipeGroup,
} from './NotebookRecipeChip';
import {
  NotebookSettingsPopover,
  type CategoryFilterConfig,
  type SourceFilterConfig,
} from './NotebookSettingsPopover';

import type { Mentionable } from '../../lib/mentionables';

const toOption = (m: NotebookComposerModeDef): ComposerOption<NotebookComposerMode> => ({
  id: m.mode,
  name: m.label,
  ...(m.shortLabel ? { shortName: m.shortLabel } : {}),
  description: m.description,
  ...(m.recommended ? { recommendedLabel: 'Empfohlen' } : {}),
});
const COMPOSER_MODE_OPTIONS = NOTEBOOK_COMPOSER_MODES.map(toOption);
const MAGIC_INTENT_LABELS: Record<MagicIntent, string> = { suche: 'Suche', chat: 'Chat' };

export { type CategoryFilterConfig, type SourceFilterConfig } from './NotebookSettingsPopover';

interface NotebookComposerProps {
  placeholder?: string;
  /** What a screen reader calls the input (default: the Grünerator's). */
  inputLabel?: string;
  sourceFilters?: SourceFilterConfig;
  categoryFilters?: CategoryFilterConfig;
  mode?: NotebookDepth;
  onModeChange?: (mode: NotebookDepth) => void;
  sourceTier?: NotebookSourceTier;
  onSourceTierChange?: (tier: NotebookSourceTier) => void;
  /** Magic Search / Manuell picker beside the send button — only on a start
   *  page, which also passes `onManualSubmit`. */
  answerMode?: NotebookComposerMode;
  onAnswerModeChange?: (mode: NotebookComposerMode) => void;
  /** Turns the picker on; while „Manuell“ is selected the composer searches
   *  instead of asking the model and hands the text here. */
  onManualSubmit?: (text: string) => void;
  /** What Magic Search („auto“) recognised in the typed text — only on the
   *  start page. „suche“ searches like „Manuell“, „chat“ sends. */
  magicIntent?: MagicIntent | null;
  /** Hands a chat question elsewhere instead of into this thread (the start
   *  page opens it in a new tab). Searches are not affected. */
  onChatSubmit?: (text: string) => void;
  /** Classes for the settings panel, which is portalled out of the surface's
   *  accent scope. */
  settingsClassName?: string;
  /** Recipe choice in the settings panel and via `@` — only where the surface
   *  offers it. A picked recipe only shapes the answer, so the answer mode
   *  picker steps aside meanwhile. */
  recipe?: Mentionable | null;
  recipeGroups?: readonly NotebookRecipeGroup[];
  onRecipeChange?: (recipe: Mentionable | null) => void;
  /** See `GrueneratorComposer`: a page anyone can open loads no account data. */
  publicSurface?: boolean;
}

export function NotebookComposer({
  placeholder = 'Stell eine Frage …',
  inputLabel,
  sourceFilters,
  categoryFilters,
  mode,
  onModeChange,
  sourceTier,
  onSourceTierChange,
  answerMode,
  onAnswerModeChange,
  onManualSubmit,
  magicIntent,
  onChatSubmit,
  settingsClassName,
  recipe = null,
  recipeGroups,
  onRecipeChange,
  publicSurface = false,
}: NotebookComposerProps) {
  const isRunning = useAuiState((s) => s.thread.isRunning);
  // Without a manual handler there is nothing to choose: every question goes
  // to the same answer path, so no picker.
  const activeAnswerMode =
    answerMode && onManualSubmit ? notebookComposerModeDef(answerMode) : null;
  const isManual = activeAnswerMode?.mode === 'manuell';
  // Magic Search can only search where the surface can.
  const activeMagicIntent = activeAnswerMode?.mode === 'auto' ? (magicIntent ?? null) : null;
  const searches = isManual || activeMagicIntent === 'suche';
  const magicSuffix = activeMagicIntent ? MAGIC_INTENT_LABELS[activeMagicIntent] : null;
  // „Manuell“ only searches, so no recipe there. Not gated on Magic Search's
  // guess: a short line reads as a search until `@` picks a recipe, and the
  // pick itself turns Magic Search off (the start page passes no intent then).
  const offersRecipes = Boolean(recipeGroups && onRecipeChange && !isManual);
  const mentionSource = useMemo(
    () =>
      offersRecipes && recipeGroups && onRecipeChange
        ? {
            sections: (query: string) => recipeMentionSections(recipeGroups, query),
            onSelect: onRecipeChange,
          }
        : undefined,
    [offersRecipes, recipeGroups, onRecipeChange]
  );
  const answerModeDetail = [
    activeAnswerMode?.shortLabel ? activeAnswerMode.label : null,
    magicSuffix,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <GrueneratorComposer
      isRunning={isRunning}
      variant="pill"
      placeholder={placeholder}
      {...(inputLabel ? { inputLabel } : {})}
      disclaimer={
        searches
          ? 'Treffer kommen direkt aus den Quellen, ohne KI.'
          : 'KI-generierte Antworten können ungenau sein — bitte vor der Veröffentlichung prüfen.'
      }
      {...(searches ? { disclaimerCompact: 'Treffer direkt aus den Quellen, ohne KI.' } : {})}
      showMentions={false}
      publicSurface={publicSurface}
      showPlusMenu={false}
      showToolToggles={false}
      // Zwei Regler mit denselben Namen (Klein/Mittel/Ultra) standen
      // nebeneinander und meinten Verschiedenes. Im Notebook löst 'Automatisch'
      // ohnehin immer auf Ultra auf — die Suchtiefe ist hier die Qualitätswahl.
      showModelPicker={false}
      {...(searches && onManualSubmit ? { onSearchSubmit: onManualSubmit } : {})}
      {...(!searches && onChatSubmit
        ? { onChatSubmit, submitHint: 'Die Antwort öffnet sich in einem neuen Tab.' }
        : {})}
      {...(mentionSource ? { mentionSource } : {})}
      slots={{
        leading: (
          <>
            <NotebookSettingsPopover
              mode={mode}
              onModeChange={onModeChange}
              sourceTier={sourceTier}
              onSourceTierChange={onSourceTierChange}
              sourceFilters={sourceFilters}
              categoryFilters={categoryFilters}
              {...(offersRecipes && recipeGroups && onRecipeChange
                ? { recipes: { value: recipe, groups: recipeGroups, onChange: onRecipeChange } }
                : {})}
              {...(settingsClassName ? { className: settingsClassName } : {})}
            />
            {offersRecipes && recipe && onRecipeChange && (
              <NotebookRecipeChip value={recipe} onRemove={() => onRecipeChange(null)} />
            )}
          </>
        ),
        // Searching („Manuell") ignores the recipe, so the mode picker stays
        // there to switch back — otherwise neither control would show.
        ...(activeAnswerMode && onAnswerModeChange && !(recipe && offersRecipes)
          ? {
              sendAdornment: (
                <ComposerOptionPicker
                  options={COMPOSER_MODE_OPTIONS}
                  value={activeAnswerMode.mode}
                  onChange={onAnswerModeChange}
                  sheetTitle="Antwortmodus wählen"
                  sectionTitle="Antwortmodus"
                  // The short name only — what Magic Search recognised shows
                  // on the send button, the label would squeeze the input.
                  triggerLabel={
                    <>
                      {activeAnswerMode.shortLabel ?? activeAnswerMode.label}
                      {answerModeDetail && (
                        <>
                          {' '}
                          <span className="sr-only">({answerModeDetail})</span>
                        </>
                      )}
                    </>
                  }
                  label="Antwortmodus wählen"
                />
              ),
            }
          : {}),
      }}
    />
  );
}
