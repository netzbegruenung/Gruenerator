/** Title, caption look and logo: free, at once, one step in the history each. */
import {
  type VideoAiOp,
  type VideoAiProjectDto,
  VIDEO_AI_CAPTION_LOOKS,
  VIDEO_AI_LIMITS,
  videoAiCaptionTemplateSchema,
} from '@gruenerator/contracts';
import { cn, Input } from '@gruenerator/ui';
import { Sparkles } from 'lucide-react';
import { useId, useState } from 'react';

import { panelHeading, pill, pillTrack } from './styles';

const HOOK_SECONDS = 3;
const LOGO_MODES = [
  { mode: 'immer', label: 'Immer' },
  { mode: 'ende', label: 'Nur am Ende' },
  { mode: 'aus', label: 'Aus' },
] as const;

export function logoMode(project: VideoAiProjectDto): (typeof LOGO_MODES)[number]['mode'] {
  const logo = project.edl?.overlays.find((o) => o.kind === 'logo');
  if (logo?.kind !== 'logo') return 'aus';
  return logo.placement === 'ecke' ? 'immer' : 'ende';
}

function HookTitle({
  project,
  apply,
}: {
  project: VideoAiProjectDto;
  apply: (ops: VideoAiOp[]) => void;
}) {
  const id = useId();
  const overlay = project.edl?.overlays.find((o) => o.kind === 'titel' && o.preset === 'hook');
  const current = overlay?.kind === 'titel' ? overlay.text : '';
  const [draft, setDraft] = useState(current);
  // A title changed elsewhere (undo, a correction) replaces the draft; adjusted
  // during render, not by remounting, so the field keeps its focus.
  const [seen, setSeen] = useState(current);
  if (seen !== current) {
    setSeen(current);
    setDraft(current);
  }
  const save = (value: string) => {
    const text = value.trim();
    setDraft(text);
    if (text === current) return;
    const first = project.edl?.segments[0].unitId;
    if (text === '') {
      if (overlay?.id) apply([{ kind: 'remove_overlay', overlayId: overlay.id }]);
    } else if (overlay) apply([{ kind: 'set_hook_title', text }]);
    else if (first) {
      apply([
        {
          kind: 'add_overlay',
          overlay: {
            kind: 'titel',
            preset: 'hook',
            text,
            atUnit: first,
            durationSeconds: HOOK_SECONDS,
          },
        },
      ]);
    }
  };
  const suggestions = (project.edl?.hookTitleVariants ?? []).filter((v) => v.text !== current);
  return (
    <section className="flex flex-col gap-3">
      <label htmlFor={`${id}-hook`} className={panelHeading}>
        Titel am Anfang
      </label>
      <Input
        id={`${id}-hook`}
        value={draft}
        maxLength={VIDEO_AI_LIMITS.maxOverlayTextChars}
        className="h-12 rounded-xl px-4 text-[17px]"
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => save(draft)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') save(draft);
        }}
      />
      {suggestions.length > 0 && (
        <ul aria-label="Vorschläge" className="flex flex-col gap-0.5">
          {suggestions.map((v) => (
            <li key={v.text}>
              <button
                type="button"
                className="flex min-h-10 w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-3 text-left text-muted-foreground hover:bg-hover-alt"
                onClick={() => save(v.text)}
              >
                <Sparkles className="size-4 shrink-0" aria-hidden />
                {v.text}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function StylePanel({
  project,
  apply,
}: {
  project: VideoAiProjectDto;
  apply: (ops: VideoAiOp[]) => void;
}) {
  const id = useId();
  const captions = project.edl?.captions;
  const template = captions?.enabled === false ? null : (captions?.template ?? null);
  const logo = logoMode(project);
  return (
    <div className="flex flex-col gap-8">
      <HookTitle project={project} apply={apply} />
      <fieldset>
        <legend className={cn(panelHeading, 'mb-3')}>Untertitel</legend>
        <div className="grid grid-cols-4 gap-2.5">
          {videoAiCaptionTemplateSchema.options.map((option) => {
            const look = VIDEO_AI_CAPTION_LOOKS[option];
            return (
              <label
                key={option}
                className="cursor-pointer rounded-[15px] border-2 border-transparent p-[5px] text-center has-checked:border-primary-500 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary-500"
              >
                <input
                  type="radio"
                  name={`${id}-look`}
                  className="sr-only"
                  checked={option === template}
                  onChange={() =>
                    apply([{ kind: 'set_captions', enabled: true, template: option }])
                  }
                />
                <span
                  aria-hidden
                  className="flex h-16 items-center justify-center rounded-[10px] bg-grey-700"
                >
                  {/* As in the video, so in its typeface: GrueneType is only for the picture. */}
                  <span
                    className="rounded-xs px-1 font-['GrueneTypeNeue','PT_Sans',sans-serif] text-[17px] leading-tight whitespace-nowrap"
                    style={{
                      color: look.primary,
                      background: look.bar ?? 'transparent',
                      textShadow: look.shadow ? '0 1px 3px rgba(0,0,0,.75)' : 'none',
                    }}
                  >
                    Das{' '}
                    <span
                      className="rounded-xs px-0.5"
                      style={{
                        color: look.highlight,
                        background: look.highlightBackground ?? 'transparent',
                      }}
                    >
                      Wort
                    </span>
                  </span>
                </span>
                <span className="block pt-1.5 pb-0.5 text-sm">{look.label}</span>
              </label>
            );
          })}
        </div>
      </fieldset>
      <fieldset>
        <legend className={cn(panelHeading, 'mb-3')}>Logo</legend>
        <div className={pillTrack}>
          {LOGO_MODES.map(({ mode, label }) => (
            <label key={mode} className={cn(pill, 'min-h-10')}>
              <input
                type="radio"
                name={`${id}-logo`}
                className="sr-only"
                checked={mode === logo}
                onChange={() => apply([{ kind: 'set_logo', mode }])}
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  );
}
