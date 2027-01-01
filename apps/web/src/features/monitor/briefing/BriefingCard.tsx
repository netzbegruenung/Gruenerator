import { cn } from '@gruenerator/ui';
import { ChevronDown } from 'lucide-react';
import { useRef, type ReactNode } from 'react';

import { DASH_FOCUS } from '@/components/dashboard/dashboardStyles';
import { CARD_TITLE, FRIEND_CARD, TEXT_BUTTON } from '@/features/friends/friendStyles';

/**
 * Die Karten von /friends; die Id steht als `?karte=` in der URL. Die ersten
 * sechs zeigt die bundesweite Ansicht, `umfrage` und `landtag` nur die
 * Land-Ansicht (`?land=`).
 */
export const BRIEFING_CARDS = [
  'themen',
  'keywords',
  'trends',
  'wichtig',
  'gruene',
  'landesverbaende',
  'umfrage',
  'landtag',
] as const;
export type BriefingCardId = (typeof BRIEFING_CARDS)[number];

/** Was jede Karte von der Seite bekommt: ob sie offen ist und wie sie umschaltet. */
export interface BriefingCardState {
  id: BriefingCardId;
  open: boolean;
  onToggle: () => void;
  /** Führt aus der offenen Karte in den Chat mit einem Friend. */
  ask?: BriefingAsk | null;
  /** Unter dem Namen eines Friends ist der Kartentitel eine Ebene tiefer. */
  heading?: 'h2' | 'h3';
}

export interface BriefingAsk {
  label: string;
  onClick: () => void;
}

/**
 * Eine Reihe Karten. Sie brechen um, sobald eine schmaler als 310 px würde.
 * Eingeklappt sind alle Karten einer Reihe gleich hoch; liegt die offene Karte
 * in der Reihe, behalten die Nachbarn ihre Höhe, statt mit leerer Fläche
 * mitzuwachsen (Abweichung vom Entwurf, 07.11.2026).
 */
export function BriefingRow({
  hasOpen,
  className,
  children,
}: {
  hasOpen: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn('flex flex-wrap gap-4', hasOpen ? 'items-start' : 'items-stretch', className)}
    >
      {children}
    </div>
  );
}

/**
 * Hülle einer Briefing-Karte: Kopf als Aufklapp-Knopf (Akkordeon-Muster,
 * `h3 > button[aria-expanded]`), darunter der Inhalt der Karte. Die Karte
 * entscheidet selbst, was sie ein- und ausgeklappt zeigt. Am Handy bleibt
 * im Bereich eines Friends eingeklappt nur der Titel stehen.
 */
export function BriefingCard({
  state,
  title,
  busy = false,
  children,
}: {
  state: BriefingCardState;
  title: string;
  busy?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  const bodyId = `briefing-${state.id}`;
  const Heading = state.heading ?? 'h2';

  const toggle = () => {
    // Eine lange offene Karte, deren Kopf schon oben aus dem Bild ist: nach dem
    // Zuklappen stünde man sonst irgendwo weiter unten auf der Seite.
    if (state.open && (ref.current?.getBoundingClientRect().top ?? 0) < 0) {
      ref.current?.scrollIntoView({ block: 'start' });
    }
    state.onToggle();
  };

  return (
    <section
      ref={ref}
      aria-busy={busy}
      className={cn(
        FRIEND_CARD,
        'relative flex-[1_1_310px]',
        state.open
          ? '@max-[640px]/friend:pt-2 @max-[640px]/friend:pb-[18px]'
          : '@max-[640px]/friend:py-2'
      )}
    >
      <Heading className="m-0 [font-family:inherit]">
        <button
          type="button"
          onClick={toggle}
          aria-expanded={state.open}
          aria-controls={bodyId}
          className={cn(
            CARD_TITLE,
            'w-full cursor-pointer justify-between gap-3 rounded-md border-0 bg-transparent p-0 text-left',
            DASH_FOCUS
          )}
        >
          {title}
          <ChevronDown
            aria-hidden
            className={cn(
              'size-5 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none',
              state.open && 'rotate-180'
            )}
          />
        </button>
      </Heading>
      <div id={bodyId} className={cn(!state.open && '@max-[640px]/friend:hidden')}>
        {children}
      </div>
      {state.ask && (
        <button
          type="button"
          onClick={state.ask.onClick}
          className={cn(TEXT_BUTTON, 'mt-auto self-start')}
        >
          {state.ask.label}
        </button>
      )}
    </section>
  );
}
