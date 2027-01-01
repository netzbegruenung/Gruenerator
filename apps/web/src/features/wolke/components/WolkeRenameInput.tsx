import { useEffect, useEffectEvent, useRef } from 'react';

interface WolkeRenameInputProps {
  name: string;
  onSave: (value: string) => void;
  /** `viaKeyboard`: mit Enter oder Escape beendet, der Fokus muss also zurück. */
  onDone: (viaKeyboard: boolean) => void;
}

/** Name direkt in der Zeile: Enter und Verlassen speichern, Escape verwirft. */
const WolkeRenameInput = ({ name, onSave, onDone }: WolkeRenameInputProps) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const finished = useRef(false);
  const discard = useEffectEvent(() => {
    finished.current = true;
    onDone(true);
  });

  useEffect(() => {
    const input = inputRef.current;
    input?.focus();
    input?.select();
    // Die Einstellungen sind ein Dialog, und der hört Escape schon in der
    // Capture-Phase am `document` ab. Nur davor lässt es sich abfangen.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.target !== input) return;
      event.stopPropagation();
      discard();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);

  const finish = (viaKeyboard: boolean) => {
    // Enter baut das Feld ab, das folgende blur darf nicht noch einmal speichern.
    if (finished.current) return;
    finished.current = true;
    onSave(inputRef.current?.value ?? '');
    onDone(viaKeyboard);
  };

  return (
    <input
      ref={inputRef}
      type="text"
      aria-label="Name des Ordners"
      defaultValue={name}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
          event.preventDefault();
          finish(true);
        }
      }}
      onBlur={() => finish(false)}
      className="h-9 w-full min-w-0 rounded-lg border border-primary-500 bg-background px-2.5 text-base text-foreground outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40"
    />
  );
};

export default WolkeRenameInput;
