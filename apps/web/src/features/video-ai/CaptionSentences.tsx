/**
 * "Untertitel": the sentences of the cut as text. Each one is its own field
 * that looks like text until it is hovered or focused; several edits are saved
 * together. Free, no model.
 */
import { Button, FieldError, Textarea, useAnnouncement } from '@gruenerator/ui';
import { Loader2 } from 'lucide-react';
import { useId, useRef, useState } from 'react';

import { type CaptionDrafts } from './useCaptionDrafts';

const MAX_SENTENCE_CHARS = 1000;

export function CaptionSentences({ captions }: { captions: CaptionDrafts }) {
  const id = useId();
  const list = useRef<HTMLOListElement>(null);
  const saveButton = useRef<HTMLButtonElement>(null);
  // Emptying a field on the way to a new wording is fine; only saving it is not.
  const [checked, setChecked] = useState(false);
  const { sentences, drafts, changed, saving, error } = captions;
  useAnnouncement(error ?? '', 'assertive');

  if (captions.loadFailed) {
    return (
      <div className="flex flex-wrap items-center gap-xs text-sm">
        <p>Die Untertitel konnten nicht geladen werden.</p>
        <Button variant="outline" size="sm" onClick={captions.reload}>
          Untertitel neu laden
        </Button>
      </div>
    );
  }
  if (sentences.length === 0) return null;

  const waiting = saving || captions.outdated;
  const save = () => {
    if (waiting || changed.length === 0) return;
    const empty = changed.find((s) => s.to === '');
    setChecked(empty !== undefined);
    if (empty) {
      list.current?.querySelector<HTMLTextAreaElement>(`[data-unit="${empty.unitId}"]`)?.focus();
    } else {
      captions.save();
    }
  };

  return (
    <section aria-labelledby={`${id}-captions`} className="space-y-xs" aria-busy={saving}>
      <h2 id={`${id}-captions`} className="text-lg font-semibold text-foreground-heading">
        Untertitel
      </h2>
      <p className="text-sm text-muted-foreground">
        Falsch geschrieben? Tippe den Satz an und verbessere ihn. Kostet nichts, der Schnitt bleibt
        gleich.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <ol ref={list} className="space-y-1">
          {sentences.map(({ unitId, text }, i) => {
            const value = drafts.get(unitId) ?? text;
            const edited = changed.some((s) => s.unitId === unitId);
            const invalid = checked && value.trim() === '';
            return (
              <li key={unitId}>
                <Textarea
                  data-unit={unitId}
                  aria-label={`Satz ${i + 1} von ${sentences.length}`}
                  aria-invalid={invalid}
                  aria-describedby={invalid ? `${id}-${unitId}` : undefined}
                  // Browsers without `field-sizing` get their height from here.
                  rows={Math.ceil(Math.max(value.length, 1) / 40)}
                  value={value}
                  maxLength={MAX_SENTENCE_CHARS}
                  readOnly={saving}
                  className={`min-h-9 py-xs ${edited ? 'border-primary-600' : 'border-transparent bg-transparent hover:border-grey-500 focus-visible:border-grey-500'}`}
                  onChange={(e) => captions.edit(unitId, e.target.value)}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing) return;
                    // A sentence has no line breaks: Enter saves, as in the hook title.
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      save();
                    } else if (e.key === 'Escape' && !saving) {
                      captions.reset(unitId);
                    }
                  }}
                />
                {invalid && (
                  <FieldError id={`${id}-${unitId}`}>
                    Der Satz darf nicht leer sein. Soll er raus, schreib das oben als Wunsch.
                  </FieldError>
                )}
              </li>
            );
          })}
        </ol>
        {error && <p className="mt-xs text-sm text-destructive">{error}</p>}
        {changed.length > captions.maxPerSave && (
          <p className="mt-xs text-sm text-muted-foreground">
            Auf einmal gehen {captions.maxPerSave} Sätze. Speichere danach noch einmal für den Rest.
          </p>
        )}
        {/* With edits the bar stays in view; the free end side leaves room for the Support button. */}
        <div
          className={`flex flex-wrap items-center gap-xs pt-xs ${changed.length > 0 ? 'sticky bottom-0 bg-background pe-28 pb-xs lg:pe-0' : ''}`}
        >
          <Button
            ref={saveButton}
            type="submit"
            variant="outline"
            className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
            aria-disabled={changed.length === 0 || waiting}
          >
            {saving && <Loader2 className="animate-spin" aria-hidden />}
            Untertitel speichern
            {changed.length > 0 && ` (${changed.length})`}
          </Button>
          {changed.length > 0 && !saving && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                captions.discard();
                setChecked(false);
                saveButton.current?.focus();
              }}
            >
              Verwerfen
            </Button>
          )}
        </div>
      </form>
    </section>
  );
}
