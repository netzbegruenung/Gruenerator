import { Check, ChevronLeft, ChevronRight } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { type ModelAnimal } from '../../../lib/modelAnimals';
import { REASONING_LEVELS } from '../../../lib/reasoningLevels';

import { AnimalWindow } from './AnimalWindow';
import { PickerTrigger } from './PickerTrigger';
import { PLAY_MS, type AnimalPickerProps, type PlayingAnimal } from './types';

/** Die Modellauswahl auf dem Handy: ein Blatt von unten, die Stufen schieben sich herein. */
export function AnimalSheet({ choices, current, onPick, reasoning }: AnimalPickerProps) {
  const [open, setOpen] = useState(false);
  const [showLevels, setShowLevels] = useState(false);
  const [playing, setPlaying] = useState<PlayingAnimal>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const reasoningRowRef = useRef<HTMLButtonElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(null);

  const stop = () => {
    if (timer.current) clearTimeout(timer.current);
  };
  useEffect(() => stop, []);

  const close = useCallback((returnFocus: boolean) => {
    stop();
    setOpen(false);
    setShowLevels(false);
    setPlaying(null);
    if (returnFocus) triggerRef.current?.focus();
  }, []);

  // Fokus in die Auswahl, Esc und Tipp daneben schließen.
  useEffect(() => {
    if (!open) return;
    panelRef.current
      ?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')
      ?.focus({ preventScroll: true });
    const onPointerDown = (e: PointerEvent) => {
      const inside = e
        .composedPath()
        .some((el) => el === panelRef.current || el === triggerRef.current);
      if (!inside) close(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close(true);
      }
    };
    // Tab aus der Auswahl heraus schließt sie, sonst bliebe sie offen hinter dem Fokus.
    const onFocusIn = (e: FocusEvent) => {
      const target = e.target as Node | null;
      if (target && !panelRef.current?.contains(target) && target !== triggerRef.current) {
        close(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('focusin', onFocusIn);
    return () => {
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, close]);

  // Ohne Verweilen wie am Desktop: das Tier tauscht und spielt danach einmal.
  const pick = (animal: ModelAnimal) => {
    onPick(animal);
    stop();
    setPlaying(null);
    timer.current = setTimeout(
      () => {
        setPlaying(animal.id);
        timer.current = setTimeout(() => setPlaying(null), PLAY_MS);
      },
      animal.id === current.id ? 30 : 520
    );
  };

  const level = reasoning?.level;
  const levelsOpen = showLevels && level != null;
  const wasLevelsOpen = useRef(false);
  useEffect(() => {
    if (levelsOpen) backRef.current?.focus({ preventScroll: true });
    else if (wasLevelsOpen.current && open) reasoningRowRef.current?.focus({ preventScroll: true });
    wasLevelsOpen.current = levelsOpen;
  }, [levelsOpen, open]);

  return (
    <>
      <PickerTrigger
        ref={triggerRef}
        current={current}
        reasoning={reasoning}
        open={open}
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => (open ? close(false) : setOpen(true))}
      />
      {createPortal(
        <>
          <div className="tierwahl-schleier" data-offen={open} aria-hidden="true" />
          <div ref={panelRef} className="tierwahl-sheet" data-offen={open}>
            <AnimalWindow choices={choices} selected={current.id} open={open} playing={playing} />
            <button
              type="button"
              className="tierwahl-griff"
              aria-label="Auswahl schließen"
              onClick={() => close(true)}
            >
              <span />
            </button>
            <div className="tierwahl-ebenen">
              <div
                className="tierwahl-ebene"
                data-weg={levelsOpen ? 'links' : null}
                inert={levelsOpen}
              >
                <div role="group" aria-label="Modell">
                  {choices.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      className="tierwahl-zeile"
                      aria-pressed={a.id === current.id}
                      onClick={() => pick(a)}
                    >
                      {a.name}
                    </button>
                  ))}
                </div>
                {reasoning && (
                  <>
                    <div className="tierwahl-trennlinie" />
                    <button
                      ref={reasoningRowRef}
                      type="button"
                      className="tierwahl-zeile"
                      disabled={!level}
                      onClick={() => setShowLevels(true)}
                    >
                      Nachdenken{' '}
                      <span className="tierwahl-aus">
                        {level?.label ?? 'Aus'}
                        {level && <ChevronRight aria-hidden size={18} />}
                      </span>
                    </button>
                  </>
                )}
              </div>
              {reasoning && level && (
                <div
                  className="tierwahl-ebene"
                  data-weg={levelsOpen ? null : 'rechts'}
                  inert={!levelsOpen}
                >
                  <button
                    ref={backRef}
                    type="button"
                    className="tierwahl-zeile tierwahl-zurueck"
                    onClick={() => setShowLevels(false)}
                  >
                    <ChevronLeft aria-hidden size={18} />
                    <span className="sr-only">Zurück von</span> Nachdenken
                  </button>
                  <div role="group" aria-label="Nachdenken">
                    {REASONING_LEVELS.map((l) => (
                      <button
                        key={l.value}
                        type="button"
                        className="tierwahl-zeile tierwahl-stufe"
                        aria-pressed={l.value === level.value}
                        onClick={() => reasoning.onChange(l)}
                      >
                        {l.label}{' '}
                        {l.recommended && <span className="tierwahl-marke">Empfohlen</span>}
                        {l.value === level.value && (
                          <Check aria-hidden className="tierwahl-haken" />
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </>,
        document.body
      )}
    </>
  );
}
