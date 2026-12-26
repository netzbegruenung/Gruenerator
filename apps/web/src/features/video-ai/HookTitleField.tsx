/**
 * The hook title of a KI-Schnitt as a plain text field: what the person types
 * is saved on Enter or when the field loses focus; the KI's variants sit below
 * as suggestions that fill the field and save at once.
 */
import { type VideoAiHookTitleVariant, VIDEO_AI_LIMITS } from '@gruenerator/contracts';
import { Input } from '@gruenerator/ui';
import { useId, useState } from 'react';

export function HookTitleField({
  current,
  variants,
  pending,
  onSave,
}: {
  current: string;
  variants: readonly VideoAiHookTitleVariant[];
  pending: boolean;
  onSave: (text: string) => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState(current);
  // A saved (or server-changed) title replaces the draft; adjusted during render,
  // not by remounting, so the field keeps its focus.
  const [seen, setSeen] = useState(current);
  if (seen !== current) {
    setSeen(current);
    setDraft(current);
  }
  const save = (text: string) => {
    const next = text.trim();
    if (next.length === 0) {
      setDraft(current);
      return;
    }
    if (next !== current && !pending) onSave(next);
  };
  return (
    <div className="space-y-xs" aria-busy={pending}>
      <label htmlFor={`${id}-hook`} className="text-sm font-medium text-foreground-heading">
        Hook-Titel
      </label>
      <Input
        id={`${id}-hook`}
        value={draft}
        readOnly={pending}
        maxLength={VIDEO_AI_LIMITS.maxOverlayTextChars}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => save(draft)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            save(draft);
          }
        }}
      />
      {variants.length > 0 && (
        <ul className="flex flex-wrap gap-xs" aria-label="Vorschläge für den Hook-Titel">
          {variants.map((v) => (
            <li key={`${v.art}:${v.text}`}>
              <button
                type="button"
                aria-pressed={v.text === draft.trim()}
                onClick={() => {
                  setDraft(v.text);
                  save(v.text);
                }}
                className="min-h-6 rounded-full border border-grey-200 px-sm py-0.5 text-left text-xs text-grey-600 hover:border-primary-600 hover:text-foreground-heading aria-pressed:border-primary-600 aria-pressed:text-foreground-heading aria-pressed:inset-ring-1 aria-pressed:inset-ring-primary-600 dark:border-grey-700 dark:text-grey-300"
              >
                {v.text}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
