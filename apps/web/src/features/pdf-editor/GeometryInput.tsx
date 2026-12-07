import { useState } from 'react';

/**
 * Typed alternative to dragging and corner handles (WCAG 2.5.7): the caller writes through the
 * same mutation the drag uses. Values are PDF points, applied on blur or Enter.
 */
export function GeometryInput({
  label,
  value,
  min,
  disabled,
  onCommit,
}: {
  label: string;
  value: number;
  min: number | null;
  disabled: boolean;
  onCommit: (value: number) => void;
}) {
  const shown = String(Math.round(value * 100) / 100);
  const [draft, setDraft] = useState(shown);
  const [seen, setSeen] = useState(shown);
  if (seen !== shown) {
    setSeen(shown);
    setDraft(shown);
  }
  const commit = () => {
    const n = Number(draft);
    if (draft.trim() === '' || !Number.isFinite(n)) {
      setDraft(shown);
      return;
    }
    const next = min === null ? n : Math.max(min, n);
    setDraft(String(Math.round(next * 100) / 100));
    if (next !== value) onCommit(next);
  };
  return (
    <label className="flex items-center gap-xs text-sm">
      <span className="w-14">{label}</span>
      <input
        type="number"
        aria-label={`${label} in Punkt`}
        min={min ?? undefined}
        step={1}
        disabled={disabled}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
        }}
        className="w-20"
      />
      <span aria-hidden="true" className="text-muted-foreground">
        pt
      </span>
    </label>
  );
}
