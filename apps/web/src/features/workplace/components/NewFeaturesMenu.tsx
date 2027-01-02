import { useAui } from '@assistant-ui/react';
import { localDay } from '@gruenerator/shared/groups';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@gruenerator/ui';
import { ChevronDown, Lightbulb } from 'lucide-react';
import { type PointerEvent, useEffect, useRef, useState } from 'react';

import { useCanSeeSites } from '../../../config/sitesGate';
import { useAuthStore } from '../../../stores/authStore';
import { NEW_FEATURES, visibleNewFeatures } from '../newFeatures';

import { cn } from '@/utils/cn';

const SHOW_MS = 4_600;
const FADE_MS = 400;

const TRIGGER_CLASS =
  'inline-flex min-h-11 items-center rounded-lg text-sm text-foreground-muted transition-colors hover:bg-grey-100 hover:text-foreground sm:min-h-8 dark:hover:bg-grey-800';

/**
 * New features under the start composer, one after the other. Each is a prompt: picking it
 * fills the composer, sending stays with the person. The arrow lists all of them.
 */
export function NewFeaturesMenu() {
  const composer = useAui().composer;
  const locale = useAuthStore((s) => (s.user?.locale === 'de-AT' ? 'de-AT' : 'de-DE'));
  const canSeeSites = useCanSeeSites();
  const rootRef = useRef<HTMLDivElement>(null);
  const pickedRef = useRef(false);
  const [index, setIndex] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const [open, setOpen] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [stopped, setStopped] = useState(false);
  const [reducedMotion] = useState(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );

  const features = visibleNewFeatures(NEW_FEATURES, {
    today: localDay(new Date()),
    locale,
    canSeeSites,
  });
  const canRotate = features.length > 1 && !reducedMotion;
  const running = canRotate && !open && !hovered && !focused && !stopped;

  useEffect(() => {
    if (!running) return;
    const timer = setTimeout(
      () => {
        if (leaving) setIndex((i) => i + 1);
        setLeaving(!leaving);
      },
      leaving ? FADE_MS : SHOW_MS
    );
    return () => clearTimeout(timer);
  }, [running, leaving]);

  if (features.length === 0) return null;
  const current = features[index % features.length];

  const focusComposer = () => {
    const root = rootRef.current?.closest('div:has(form.composer-root)');
    root?.querySelector<HTMLTextAreaElement>('form.composer-root textarea')?.focus();
  };

  // On both buttons: the text stands still while someone is about to read or press it.
  const hold = {
    // A tap also enters, but never leaves: only a mouse can hold the text.
    onPointerEnter: (event: PointerEvent) => setHovered(event.pointerType === 'mouse'),
    onPointerLeave: () => setHovered(false),
    onFocus: () => setFocused(true),
    onBlur: () => setFocused(false),
  };

  return (
    <div ref={rootRef} className="flex min-w-0 items-center">
      <button
        type="button"
        title={current.prompt}
        {...hold}
        className={cn(TRIGGER_CLASS, 'min-w-0 gap-1.5 pl-2 sm:pr-2')}
        onClick={() => {
          composer.setText(current.prompt);
          focusComposer();
        }}
      >
        <Lightbulb className="h-4 w-4 shrink-0" aria-hidden />
        {/* All texts share one cell: the widest sets the width, so the arrow beside it stands still. */}
        <span className="grid min-w-0 text-left">
          {features.map((feature) => {
            const isCurrent = feature.id === current.id;
            return (
              <span
                key={feature.id}
                aria-hidden={!isCurrent}
                className={cn(
                  'col-start-1 row-start-1 truncate transition duration-400 motion-reduce:transition-none',
                  !isCurrent && 'invisible translate-y-2 opacity-0',
                  isCurrent && leaving && running && '-translate-y-2 opacity-0'
                )}
              >
                Neu: <span className="sm:hidden">{feature.short}</span>
                <span className="hidden sm:inline">{feature.prompt}</span>
              </span>
            );
          })}
        </span>
      </button>
      {features.length > 1 && (
        <DropdownMenu open={open} onOpenChange={setOpen}>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label="Alle neuen Features"
              {...hold}
              className={cn(TRIGGER_CLASS, 'min-w-9 shrink-0 justify-center sm:min-w-8')}
            >
              <ChevronDown className="h-3.5 w-3.5" aria-hidden />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            side="bottom"
            collisionPadding={16}
            className="max-w-[calc(100vw-2rem)] p-1.5"
            onCloseAutoFocus={(event) => {
              if (!pickedRef.current) return;
              pickedRef.current = false;
              event.preventDefault();
              focusComposer();
            }}
          >
            <div className="flex min-h-9 items-center justify-between pl-3 text-[13px] text-foreground-muted">
              <span>Neu im Grünerator</span>
              {canRotate && (
                <DropdownMenuItem
                  className="px-3 text-[13px] text-foreground-muted"
                  onSelect={(event) => {
                    event.preventDefault();
                    setStopped(!stopped);
                  }}
                >
                  {stopped ? 'Weiterlaufen' : 'Anhalten'}
                </DropdownMenuItem>
              )}
            </div>
            {features.map(({ id, prompt, icon: Icon }) => (
              <DropdownMenuItem
                key={id}
                className="min-h-11 gap-3 px-3 py-2 text-[15px] hover:bg-hover-alt sm:min-h-11"
                // Radix moves focus to the hovered item, and every focus move re-renders
                // all items. preventDefault skips that move (Radix checks it); the hover
                // colour comes from CSS, arrow keys still move the focus.
                onPointerMove={(event) => event.preventDefault()}
                onPointerLeave={(event) => event.preventDefault()}
                onSelect={() => {
                  pickedRef.current = true;
                  composer.setText(prompt);
                }}
              >
                <Icon className="h-4 w-4 shrink-0 text-foreground-muted" aria-hidden />
                <span>{prompt}</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}
