import { ChevronDown } from 'lucide-react';

import { cn, composerToolbarButtonClass } from '../../../lib/utils';
import { useChatDensity } from '../chatDensityContext';

import { type AnimalPickerProps } from './types';

export function PickerTrigger({
  current,
  reasoning,
  open,
  ...props
}: Pick<AnimalPickerProps, 'current' | 'reasoning'> & {
  open: boolean;
} & React.ComponentProps<'button'>) {
  const isCompact = useChatDensity() === 'compact';
  const level = reasoning?.level ?? null;
  return (
    <button
      type="button"
      {...props}
      className={cn(
        'tierwahl-trigger min-w-0',
        composerToolbarButtonClass(isCompact),
        // Auf Augenhöhe mit dem Rollen-Chip links (36px, rund); kompakt bleibt die Toolbar-Größe.
        !isCompact && 'h-9 gap-1 rounded-full px-3 py-0 max-sm:gap-0.5 max-sm:px-2'
      )}
    >
      {/* Der Name für Screenreader entsteht aus dem sichtbaren Text und den
          Zusätzen: „Modell Ausgewogen Nachdenken Automatisch“. Ohne Komma, weil
          Chrome vor versteckten Text ein Leerzeichen setzt. Bei 320 px passt
          „Ausgewogen“ nicht neben Diktat und Senden, dann kürzt sich der Text.
          `relative`, damit er auch die Zusätze abschneidet: Sie sind absolut
          positioniert und machten sonst die Seite breiter. */}
      <span className="relative truncate">
        <span className="sr-only">Modell</span> {current.name}{' '}
        {reasoning && <span className="sr-only">Nachdenken</span>}{' '}
        {/* Sichtbar nur die Abweichung: „Automatisch“ machte den Knopf breiter,
            und das Tier rückte über die Begrüßung. */}
        {level && level.value !== 'auto' ? (
          <span className="text-muted-foreground">{level.label}</span>
        ) : (
          reasoning && <span className="sr-only">{level?.label ?? 'aus'}</span>
        )}
      </span>
      <ChevronDown
        aria-hidden
        className={`h-3.5 w-3.5 shrink-0 transition-transform duration-200 motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}
      />
    </button>
  );
}
