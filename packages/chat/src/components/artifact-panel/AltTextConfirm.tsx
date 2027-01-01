import { getContractsClient } from '@gruenerator/shared/api';
import { Button } from '@gruenerator/ui';
import { Loader2 } from 'lucide-react';
import { useId, useState } from 'react';

import { CopyTextButton } from '../message-parts/CopyTextButton';

/** Same cap as the canvas editor's alt-text tool. */
const ALT_TEXT_MAX = 1000;

type Step =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'draft'; text: string; suggested: boolean }
  | { kind: 'confirmed'; text: string };

/**
 * Alt text for a sharepic as a suggestion the person confirms (#6269): the model
 * proposes one from the rendered image plus the slide texts, the person edits it,
 * and only „Übernehmen" makes it the alt text. Nothing is applied on its own,
 * because a vision model misreads images and the post is published under the
 * person's name.
 */
export function AltTextConfirm({
  imageBase64,
  texts,
  initial = null,
  onConfirm,
}: {
  imageBase64: string;
  /** The slide's texts, so the model copies spelling, numbers and names. */
  texts: string[];
  /** An alt text confirmed earlier (saved on the variant): starts in the confirmed state. */
  initial?: string | null;
  onConfirm: (altText: string) => void;
}) {
  const [step, setStep] = useState<Step>(
    initial ? { kind: 'confirmed', text: initial } : { kind: 'idle' }
  );
  const fieldId = useId();
  const hintId = useId();

  const suggest = async () => {
    setStep({ kind: 'loading' });
    let text: string | null = null;
    try {
      const result = await getContractsClient().texte.generateSlideAltTexts({
        body: { slides: [{ imageBase64, texts }] },
      });
      if (result.status === 200) text = result.body.altTexts[0] ?? null;
    } catch {
      text = null;
    }
    setStep({ kind: 'draft', text: text?.slice(0, ALT_TEXT_MAX) ?? '', suggested: !!text });
  };

  if (step.kind === 'confirmed') {
    return (
      <section aria-label="Alt-Text" className="rounded-lg border border-border bg-background p-3">
        <div className="mb-1 flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-foreground-muted">Alt-Text</span>
          <div className="flex items-center gap-1">
            <CopyTextButton
              text={step.text}
              ariaLabel="Alt-Text kopieren"
              className="rounded-md p-1.5 text-foreground-muted hover:bg-primary/10"
            />
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setStep({ kind: 'draft', text: step.text, suggested: false })}
            >
              Bearbeiten
            </Button>
          </div>
        </div>
        <p className="text-sm text-foreground">{step.text}</p>
      </section>
    );
  }

  if (step.kind === 'draft') {
    const hint = step.suggested
      ? 'KI-Vorschlag: Prüfe und ergänze ihn, bevor du ihn übernimmst.'
      : step.text
        ? 'Du bearbeitest den übernommenen Alt-Text.'
        : 'Kein Vorschlag möglich. Du kannst den Alt-Text selbst schreiben.';
    return (
      <section aria-label="Alt-Text" className="rounded-lg border border-border bg-background p-3">
        <label htmlFor={fieldId} className="mb-1 block text-xs font-medium text-foreground-muted">
          Alt-Text
        </label>
        <textarea
          id={fieldId}
          aria-describedby={hintId}
          value={step.text}
          maxLength={ALT_TEXT_MAX}
          rows={4}
          onChange={(e) => setStep({ ...step, text: e.target.value })}
          className="w-full resize-y rounded-md border border-border bg-background p-2 text-sm text-foreground"
        />
        <p id={hintId} className="mt-1 text-xs text-foreground-muted">
          {hint}
        </p>
        <div className="mt-2 flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={() => setStep({ kind: 'idle' })}>
            Verwerfen
          </Button>
          <Button
            size="sm"
            disabled={!step.text.trim()}
            onClick={() => {
              const text = step.text.trim();
              onConfirm(text);
              setStep({ kind: 'confirmed', text });
            }}
          >
            Übernehmen
          </Button>
        </div>
      </section>
    );
  }

  return (
    <Button
      variant="outline"
      size="sm"
      className="self-start"
      disabled={step.kind === 'loading'}
      onClick={() => void suggest()}
    >
      {step.kind === 'loading' ? (
        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
      ) : null}
      Alt-Text vorschlagen
    </Button>
  );
}
