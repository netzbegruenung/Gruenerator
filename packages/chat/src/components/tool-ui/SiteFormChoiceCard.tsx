'use client';

import { useAnnouncement } from '@gruenerator/ui';
import { LayoutTemplate, Loader2 } from 'lucide-react';
import { memo, useContext, useState } from 'react';

import { useReadonlyMode } from '../../context/ReadonlyModeContext';
import { SiteFormPreviewContext } from '../../context/SiteFormPreviewContext';
import {
  useConfirmActionStore,
  useConfirmCard,
  type ConfirmOutcomeHandler,
} from '../../stores/confirmActionStore';
import { useUserProfileStore } from '../../stores/userProfileStore';

import type { ConfirmActionData } from '../../types/messageMetadata';
import type { SiteFormDesign, SiteFormField, SiteFormSuggestion } from '@gruenerator/contracts';

/** The names on the overview page (`formatGroups`); apps/web checks that they match. */
export const SITE_FORM_DESIGN_NAMES: Record<SiteFormDesign, string> = {
  klar: 'Klar',
  plakat: 'Plakat',
  kacheln: 'Kacheln',
  karte: 'Karte',
  bild: 'Bild',
};

const FIELD_LABELS: Record<SiteFormField, string> = {
  funktion: 'Funktion',
  telefon: 'Telefon',
  email: 'E-Mail',
  anschrift: 'Anschrift',
  foto: 'Foto',
  instagram: 'Instagram',
  facebook: 'Facebook',
  twitter: 'X',
  linkedin: 'LinkedIn',
  mastodon: 'Mastodon',
  youtube: 'YouTube',
};

function originText({ label, date }: SiteFormSuggestion['origin'], locale: string): string {
  const day = date ? new Date(date) : null;
  return day && !Number.isNaN(day.getTime())
    ? `aus „${label}“, ${day.toLocaleDateString(locale, { day: 'numeric', month: 'long' })}`
    : `aus „${label}“`;
}

function SuggestionValue({ suggestion }: { suggestion: SiteFormSuggestion }) {
  if (suggestion.field !== 'foto') {
    return <span className="text-foreground [overflow-wrap:anywhere]">{suggestion.value}</span>;
  }
  return <img src={suggestion.value} alt="" className="size-10 rounded-md object-cover" />;
}

/**
 * The open design card: the designs with the person's details, what else could go on the page, and
 * one button per design. The click creates the page; no model runs.
 */
export const SiteFormChoiceCard = memo(function SiteFormChoiceCard({
  action,
  onOutcome,
}: {
  action: ConfirmActionData;
  onOutcome: ConfirmOutcomeHandler;
}) {
  const { status, error } = useConfirmCard(action);
  const decide = useConfirmActionStore((s) => s.decide);
  const reset = useConfirmActionStore((s) => s.reset);
  const readonly = useReadonlyMode();
  const Preview = useContext(SiteFormPreviewContext);
  const locale = useUserProfileStore((s) => (s.locale === 'de-AT' ? 'de-AT' : 'de-DE'));
  const proposal = action.siteForm;
  const [ticked, setTicked] = useState<readonly string[]>(() =>
    (proposal?.suggestions ?? []).filter((s) => s.preselected).map((s) => s.id)
  );
  const [chosen, setChosen] = useState<SiteFormDesign | null>(null);
  const busy = status === 'loading';
  useAnnouncement(busy ? 'Wird angelegt' : '');
  useAnnouncement(status === 'error' ? (error ?? '') : '', 'assertive');

  if (!proposal) return null;
  const { designs, suggestions } = proposal;

  const toggle = (id: string) =>
    setTicked((ids) => (ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id]));

  const use = async (design: SiteFormDesign) => {
    if (busy) return;
    setChosen(design);
    // A failed try stays on this card, so the next click starts over.
    if (status === 'error') reset(action.actionId);
    await decide(action, true, onOutcome, { design, suggestionIds: [...ticked] });
  };

  return (
    <div className="@container my-5 rounded-xl border border-primary/20 bg-primary/5 px-4 py-3">
      <div className="mb-3 flex items-start gap-2">
        <LayoutTemplate className="mt-0.5 size-4 flex-shrink-0 text-primary" aria-hidden />
        <div className="min-w-0">
          <p className="text-sm font-medium text-foreground">{action.title}</p>
          {action.description && (
            <p className="mt-0.5 text-xs text-foreground-muted">{action.description}</p>
          )}
        </div>
      </div>

      <ul className="m-0 flex snap-x snap-mandatory list-none gap-3 overflow-x-auto p-0 pb-1 @[36rem]:grid @[36rem]:grid-cols-3 @[36rem]:overflow-visible">
        {designs.map((design) => (
          // Narrower than the row, so the next design peeks in from the side.
          <li
            key={design}
            className="m-0 flex w-[72%] flex-shrink-0 snap-start flex-col gap-2 @[36rem]:w-auto"
          >
            {Preview && (
              <Preview proposal={proposal} choice={{ design, suggestionIds: [...ticked] }} />
            )}
            <span className="text-sm font-medium text-foreground">
              {SITE_FORM_DESIGN_NAMES[design]}
            </span>
            {!readonly && (
              <button
                type="button"
                aria-label={`${SITE_FORM_DESIGN_NAMES[design]} verwenden`}
                onClick={() => void use(design)}
                // Not `disabled`: that would drop the keyboard focus on every try.
                aria-disabled={busy}
                className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-1.5 rounded-full bg-primary-600 px-3 text-sm text-white transition-colors hover:bg-primary-600/90 aria-disabled:cursor-not-allowed aria-disabled:opacity-60"
              >
                {busy && chosen === design && (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden />
                )}
                {busy && chosen === design ? 'Wird angelegt …' : 'Verwenden'}
              </button>
            )}
          </li>
        ))}
      </ul>

      {!readonly && suggestions.length > 0 && (
        <fieldset className="m-0 mt-3 min-w-0 border-0 p-0" disabled={busy}>
          <legend className="p-0 text-xs font-medium text-foreground">Auch übernehmen?</legend>
          {suggestions.map((suggestion) => (
            <label
              key={suggestion.id}
              className="flex min-h-11 cursor-pointer items-center gap-3 py-1 text-sm"
            >
              <input
                type="checkbox"
                checked={ticked.includes(suggestion.id)}
                onChange={() => toggle(suggestion.id)}
                className="size-5 flex-shrink-0 cursor-pointer accent-primary-600"
              />
              <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 text-foreground-muted">
                {FIELD_LABELS[suggestion.field]}
                <SuggestionValue suggestion={suggestion} />
                <span className="w-full text-xs">{originText(suggestion.origin, locale)}</span>
              </span>
            </label>
          ))}
        </fieldset>
      )}

      {status === 'error' && <p className="mt-2 text-sm text-destructive">{error}</p>}

      {readonly ? (
        <p className="mt-2 text-xs text-foreground-muted">Wartet auf Bestätigung</p>
      ) : (
        <button
          type="button"
          onClick={() => {
            if (status === 'error') reset(action.actionId);
            void decide(action, false, onOutcome);
          }}
          disabled={busy}
          className="mt-2 inline-flex min-h-11 cursor-pointer items-center rounded-full border border-grey-300 bg-background px-4 text-sm text-foreground transition-colors hover:bg-grey-100 disabled:cursor-not-allowed disabled:opacity-60 dark:border-grey-600 dark:hover:bg-grey-800"
        >
          {action.cancelLabel}
        </button>
      )}
    </div>
  );
});
