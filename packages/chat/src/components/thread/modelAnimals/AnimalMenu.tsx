import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@gruenerator/ui';
import { Check } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { type ModelAnimalId } from '../../../lib/modelAnimals';
import { REASONING_LEVELS } from '../../../lib/reasoningLevels';

import { AnimalFigure } from './AnimalFigure';
import { AnimalWindow } from './AnimalWindow';
import { PickerTrigger } from './PickerTrigger';
import { PLAY_MS, type AnimalPickerProps, type PlayingAnimal } from './types';

const MENU_GAP = 13;
const WINDOW_HEIGHT = 104;
// Aus animalModelPicker.css: Zeile 48, Rand und Innenabstand 2 × 7, Trennlinie 13.
const ROW_HEIGHT = 48;
const FRAME = 14;
const SEPARATOR_HEIGHT = 13;
const LEVELS_HEIGHT = REASONING_LEVELS.length * 44 + FRAME;

interface Layout {
  windowLeft: number;
  edgeTop: number;
  side: 'top' | 'bottom';
  /** Beide relativ zum Knopf, an dem Radix das Menü ausrichtet. */
  sideOffset: number;
  alignOffset: number;
  /** Gesetzt, wenn das Menü auf keiner Seite ganz Platz hat: es scrollt dann. */
  maxHeight: number | null;
  /** Das Tier über dem Composer weicht zuerst, wenn oben der Platz knapp ist. */
  showWindow: boolean;
}

function layoutFor(trigger: HTMLElement, menuHeight: number): Layout {
  const t = trigger.getBoundingClientRect();
  const form = (
    trigger.closest('form') ??
    trigger.parentElement ??
    trigger
  ).getBoundingClientRect();
  const right = Math.min(form.right - 10, window.innerWidth - 8);
  // Platz je Seite. Oben steht über dem Composer das Tier (WINDOW_HEIGHT);
  // reicht der Platz mit ihm nicht, weicht es, bevor das Menü scrollen muss.
  const below = window.innerHeight - 8 - (form.bottom + MENU_GAP);
  const aboveWithWindow = form.top - WINDOW_HEIGHT - 16;
  const aboveBare = form.top - MENU_GAP - 8;
  const place = (
    side: Layout['side'],
    showWindow: boolean,
    maxHeight: number | null = null
  ): Layout => ({
    windowLeft: t.left + t.width / 2 - 42,
    edgeTop: form.top,
    side,
    sideOffset:
      side === 'bottom'
        ? form.bottom + MENU_GAP - t.bottom
        : t.top - (showWindow ? form.top - WINDOW_HEIGHT - 8 : form.top - MENU_GAP),
    alignOffset: t.right - right,
    maxHeight,
    showWindow,
  });
  // Unten ist der Platz aus dem Entwurf; im Thread (Composer am Fuß) über dem Tier.
  if (menuHeight <= below) return place('bottom', true);
  if (menuHeight <= aboveWithWindow) return place('top', true);
  if (menuHeight <= aboveBare) return place('top', false);
  return below >= aboveBare
    ? place('bottom', true, Math.max(below, 0))
    : place('top', false, Math.max(aboveBare, 0));
}

/** Eine Auswahl lässt das Menü offen: Modell und Stufe wählt man oft zusammen. */
const keepOpen = (e: Event) => e.preventDefault();

/** Die Modellauswahl ab Tablet-Breite: ein Menü am Composer, „Nachdenken“ daneben. */
export function AnimalMenu({ choices, current, onPick, reasoning }: AnimalPickerProps) {
  const [open, setOpen] = useState(false);
  const [playing, setPlaying] = useState<PlayingAnimal>(null);
  const [layout, setLayout] = useState<Layout | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(null);

  const menuHeight =
    choices.length * ROW_HEIGHT + FRAME + (reasoning ? SEPARATOR_HEIGHT + ROW_HEIGHT : 0);

  const measure = useCallback(() => {
    if (triggerRef.current) setLayout(layoutFor(triggerRef.current, menuHeight));
  }, [menuHeight]);

  useLayoutEffect(() => {
    if (!open) return;
    measure();
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
    // Modell und Stufe ändern die Breite des Knopfs, das Tier rückt zur neuen Mitte.
  }, [open, measure, current.id, reasoning?.level]);

  const stop = () => {
    if (timer.current) clearTimeout(timer.current);
  };
  useEffect(() => stop, []);

  // Schnelles Drüberwischen löst nichts aus, erst 160 ms Verweilen.
  const dwell = (id: ModelAnimalId) => {
    stop();
    if (playing === id) return;
    timer.current = setTimeout(() => {
      setPlaying(id);
      timer.current = setTimeout(() => setPlaying(null), PLAY_MS);
    }, 160);
  };

  const level = reasoning?.level;

  return (
    <>
      <DropdownMenu open={open} onOpenChange={setOpen} modal={false}>
        <DropdownMenuTrigger asChild>
          <PickerTrigger ref={triggerRef} current={current} reasoning={reasoning} open={open} />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          className="tierwahl-menue"
          align="end"
          side={layout?.side ?? 'bottom'}
          sideOffset={layout?.sideOffset ?? MENU_GAP}
          alignOffset={layout?.alignOffset ?? 0}
          avoidCollisions={false}
          style={{ maxHeight: layout?.maxHeight ?? 'none' }}
        >
          <DropdownMenuRadioGroup
            aria-label="Modell"
            value={current.id}
            onValueChange={(id) => {
              const animal = choices.find((a) => a.id === id);
              if (animal) onPick(animal);
            }}
          >
            {choices.map((a) => (
              <DropdownMenuRadioItem
                key={a.id}
                value={a.id}
                indicator="none"
                className={`tierwahl-modell${playing === a.id ? ' tierwahl-spielt' : ''}`}
                onSelect={keepOpen}
                onMouseEnter={() => dwell(a.id)}
                onMouseLeave={stop}
              >
                {a.name}
                {a.figure && <AnimalFigure figure={a.figure} size={32} />}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          {reasoning && (
            <>
              <DropdownMenuSeparator className="tierwahl-trennlinie" />
              {level ? (
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger className="tierwahl-modell tierwahl-nachdenken">
                    Nachdenken
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent
                    className="tierwahl-menue tierwahl-stufen"
                    // 6 px neben dem Menü, Unterkanten bündig: die Zeile sitzt 7 px im Menü.
                    sideOffset={MENU_GAP}
                    alignOffset={ROW_HEIGHT + FRAME / 2 - LEVELS_HEIGHT}
                    collisionPadding={8}
                  >
                    <DropdownMenuRadioGroup
                      aria-label="Nachdenken"
                      value={level.value}
                      onValueChange={(value) => {
                        const next = REASONING_LEVELS.find((l) => l.value === value);
                        if (next) reasoning.onChange(next);
                      }}
                    >
                      {REASONING_LEVELS.map((l) => (
                        <DropdownMenuRadioItem
                          key={l.value}
                          value={l.value}
                          indicator="none"
                          className="tierwahl-stufe"
                          onSelect={keepOpen}
                        >
                          {l.label}{' '}
                          {l.recommended && <span className="tierwahl-marke">Empfohlen</span>}
                          {l.value === level.value && (
                            <Check aria-hidden className="tierwahl-haken" />
                          )}
                        </DropdownMenuRadioItem>
                      ))}
                    </DropdownMenuRadioGroup>
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
              ) : (
                <DropdownMenuItem disabled className="tierwahl-modell">
                  Nachdenken <span className="tierwahl-aus">Aus</span>
                </DropdownMenuItem>
              )}
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {layout?.showWindow &&
        createPortal(
          <AnimalWindow
            choices={choices}
            selected={current.id}
            open={open}
            playing={null}
            style={{ left: layout.windowLeft, top: layout.edgeTop - WINDOW_HEIGHT }}
            pawStyle={{ left: layout.windowLeft, top: layout.edgeTop - 6 }}
          />,
          document.body
        )}
    </>
  );
}
