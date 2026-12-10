import { cn } from '../lib/cn';

/**
 * Lade-Platzhalter, der erst nach 300 ms sichtbar wird.
 *
 * Was schneller lädt (der Normalfall im WLAN), zeigt nie ein Skeleton — ein
 * kurzes Aufblitzen wirkt wie Flackern, nicht wie Ladeanzeige. Der Platz ist
 * von Anfang an belegt, beim Erscheinen springt also nichts.
 *
 * Verzögert wird über `visibility`, nicht `opacity`: `animate-pulse` animiert
 * bereits `opacity`, und eine Animation schlägt die `@starting-style`-Regel,
 * sodass gar keine Transition entstünde. Bei reduzierter Bewegung
 * (`accessibility.css`) kürzt die App nur die Dauer, nicht die Verzögerung.
 */
const DELAYED_REVEAL = 'transition-[visibility] delay-300 starting:invisible';

function Skeleton({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="skeleton"
      className={cn('animate-pulse rounded-md bg-muted', DELAYED_REVEAL, className)}
      {...props}
    />
  );
}

export { Skeleton };
