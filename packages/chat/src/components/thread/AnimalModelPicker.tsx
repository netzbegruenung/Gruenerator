'use client';

import { useIsMobile } from '@gruenerator/ui';
import { ChevronDown } from 'lucide-react';
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { useModelPreferencesContext } from '../../context/ModelPreferencesContext';
import { visibleComposerModels } from '../../lib/composerControls';
import {
  animalForModel,
  visibleModelAnimals,
  type ModelAnimal,
  type ModelAnimalId,
} from '../../lib/modelAnimals';
import { AUTO_MODEL_ID } from '../../lib/resolveAutoModel';
import { useScopedSelectedModel, useScopedSetSelectedModel } from '../../lib/useScopedAgentState';
import { cn, composerToolbarButtonClass } from '../../lib/utils';

import { useChatDensity } from './chatDensityContext';
import { AnimalFigure } from './modelAnimals/AnimalFigure';
import './animalModelPicker.css';

const MENU_GAP = 12;
const WINDOW_HEIGHT = 104;
const TILE_WIDTH = 92;

interface Layout {
  windowLeft: number;
  edgeTop: number;
  menuLeft: number;
  menuWidth: number;
  menuTop: number | null;
  menuBottom: number | null;
  /** Gesetzt, wenn das Menü auf keiner Seite ganz Platz hat: es scrollt dann. */
  menuMaxHeight: number | null;
  /** Das Tier über dem Composer weicht zuerst, wenn oben der Platz knapp ist. */
  showWindow: boolean;
}

function useAnimalChoices(): {
  choices: readonly ModelAnimal[];
  visibleModelIds: ReadonlySet<string>;
} {
  const { enabledModelIds } = useModelPreferencesContext();
  return useMemo(() => {
    const visibleModelIds = new Set<string>(
      visibleComposerModels(enabledModelIds).map((m) => m.id)
    );
    return { choices: visibleModelAnimals(visibleModelIds), visibleModelIds };
  }, [enabledModelIds]);
}

/** Das Tier im 84×104-Fenster, Pfoten auf der Kante. Nur das gewählte ist oben. */
function AnimalWindow({
  choices,
  selected,
  open,
  playing,
  style,
  pawStyle,
}: {
  choices: readonly ModelAnimal[];
  selected: ModelAnimalId;
  open: boolean;
  playing: ModelAnimalId | null;
  style?: React.CSSProperties;
  pawStyle?: React.CSSProperties;
}) {
  return (
    <>
      <div className="tierwahl-fenster" aria-hidden="true" style={style}>
        {choices.map(({ id, figure }) =>
          figure ? (
            <span
              key={id}
              className={`tierwahl-figur${playing === id ? ' tierwahl-spielt' : ''}`}
              data-da={open && id === selected}
            >
              <AnimalFigure figure={figure} size={84} />
            </span>
          ) : null
        )}
      </div>
      <div className="tierwahl-pfoten" aria-hidden="true" style={pawStyle}>
        {choices.map(({ id, paw }) =>
          paw ? (
            <span key={id} className="tierwahl-pfote" data-da={open && id === selected}>
              <span style={{ background: paw }} />
              <span style={{ background: paw }} />
            </span>
          ) : null
        )}
      </div>
    </>
  );
}

/**
 * Modellauswahl mit Tieren (Entwurf „Modellauswahl mit Tieren“, D2b). Ein Tier
 * ist eine Lane; die Wahl schreibt `selectedModel` wie vorher `ModelPicker`.
 */
export const AnimalModelPicker = memo(function AnimalModelPicker() {
  const isMobile = useIsMobile();
  const isCompact = useChatDensity() === 'compact';
  const { choices, visibleModelIds } = useAnimalChoices();
  const selectedModel = useScopedSelectedModel();
  const setSelectedModel = useScopedSetSelectedModel();
  const current = animalForModel(choices, selectedModel);
  const selected = current.id;
  const setSelected = useCallback(
    (id: ModelAnimalId) => {
      const animal = choices.find((a) => a.id === id);
      if (animal) setSelectedModel(animal.modelId);
    },
    [choices, setSelectedModel]
  );
  const [open, setOpen] = useState(false);
  const [playing, setPlaying] = useState<ModelAnimalId | null>(null);
  const [layout, setLayout] = useState<Layout | null>(null);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const dwellTimer = useRef<ReturnType<typeof setTimeout>>(null);
  const playTimer = useRef<ReturnType<typeof setTimeout>>(null);

  const stopTimers = useCallback(() => {
    if (dwellTimer.current) clearTimeout(dwellTimer.current);
    if (playTimer.current) clearTimeout(playTimer.current);
  }, []);

  const close = useCallback(
    (returnFocus: boolean) => {
      stopTimers();
      setOpen(false);
      setPlaying(null);
      if (returnFocus) triggerRef.current?.focus();
    },
    [stopTimers]
  );

  // Einmal die Geste: 850 ms, danach wieder Ruhe.
  const play = useCallback((id: ModelAnimalId, delay: number) => {
    if (playTimer.current) clearTimeout(playTimer.current);
    playTimer.current = setTimeout(() => {
      setPlaying(id);
      playTimer.current = setTimeout(() => setPlaying(null), 850);
    }, delay);
  }, []);

  useEffect(() => stopTimers, [stopTimers]);

  // Eine Lane, die nicht mehr sichtbar ist (Panda entzogen, in den Einstellungen
  // abgeschaltet), fällt auf Ausgewogen.
  useEffect(() => {
    if (selectedModel !== AUTO_MODEL_ID && !visibleModelIds.has(selectedModel)) {
      setSelectedModel(AUTO_MODEL_ID);
    }
  }, [selectedModel, visibleModelIds, setSelectedModel]);

  const measure = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const t = trigger.getBoundingClientRect();
    const form = (
      trigger.closest('form') ??
      trigger.parentElement ??
      trigger
    ).getBoundingClientRect();
    const menuWidth = Math.min(choices.length * TILE_WIDTH + 10, window.innerWidth - 16);
    // scrollHeight, nicht offsetHeight: ein schon begrenztes Menü misst sonst seine Grenze.
    const menuHeight = panelRef.current?.scrollHeight ?? 160;
    const menuLeft = Math.max(8, Math.min(form.right - 10, window.innerWidth - 8) - menuWidth);
    // Platz je Seite. Oben steht über dem Composer das Tier (WINDOW_HEIGHT);
    // reicht der Platz mit ihm nicht, weicht es, bevor das Menü scrollen muss.
    const below = window.innerHeight - 8 - (form.bottom + MENU_GAP);
    const aboveWithWindow = form.top - WINDOW_HEIGHT - 16;
    const aboveBare = form.top - MENU_GAP - 8;
    const base = { windowLeft: t.left + t.width / 2 - 42, edgeTop: form.top, menuLeft, menuWidth };
    const placeBelow = (maxHeight: number | null): Layout => ({
      ...base,
      menuTop: form.bottom + MENU_GAP,
      menuBottom: null,
      menuMaxHeight: maxHeight,
      showWindow: true,
    });
    const placeAbove = (withWindow: boolean, maxHeight: number | null): Layout => ({
      ...base,
      menuTop: null,
      menuBottom:
        window.innerHeight - (withWindow ? form.top - WINDOW_HEIGHT - 8 : form.top - MENU_GAP),
      menuMaxHeight: maxHeight,
      showWindow: withWindow,
    });
    // Unten ist der Platz aus dem Entwurf; im Thread (Composer am Fuß) über dem Tier.
    setLayout(
      menuHeight <= below
        ? placeBelow(null)
        : menuHeight <= aboveWithWindow
          ? placeAbove(true, null)
          : menuHeight <= aboveBare
            ? placeAbove(false, null)
            : below >= aboveBare
              ? placeBelow(Math.max(below, 0))
              : placeAbove(false, Math.max(aboveBare, 0))
    );
  }, [choices.length]);

  useLayoutEffect(() => {
    if (!open || isMobile) return;
    measure();
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
    // `selected` ändert die Breite des Knopfs, das Tier rückt zur neuen Mitte.
  }, [open, isMobile, measure, selected]);

  // Fokus in die Auswahl, Esc und Klick daneben schließen.
  useEffect(() => {
    if (!open) return;
    const pressed = panelRef.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
    pressed?.focus({ preventScroll: true });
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

  const pick = (id: ModelAnimalId) => {
    setSelected(id);
    // Auf dem Handy gibt es kein Verweilen: das Tier tauscht und spielt danach einmal.
    if (isMobile) {
      setPlaying(null);
      play(id, id === selected ? 30 : 520);
    }
  };

  // Schnelles Drüberwischen löst nichts aus, erst 160 ms Verweilen.
  const dwell = (id: ModelAnimalId) => {
    if (dwellTimer.current) clearTimeout(dwellTimer.current);
    if (playing === id) return;
    dwellTimer.current = setTimeout(() => play(id, 0), 160);
  };
  const leave = () => {
    if (dwellTimer.current) clearTimeout(dwellTimer.current);
  };

  const trigger = (
    <button
      ref={triggerRef}
      type="button"
      className={cn(
        'tierwahl-trigger min-w-0',
        composerToolbarButtonClass(isCompact),
        // Auf Augenhöhe mit dem Rollen-Chip links (36px, rund); kompakt bleibt die Toolbar-Größe.
        !isCompact && 'h-9 gap-1 rounded-full px-3 py-0 max-sm:gap-0.5 max-sm:px-2'
      )}
      aria-expanded={open}
      aria-haspopup="true"
      onClick={() => (open ? close(false) : setOpen(true))}
    >
      <span className="sr-only">Modell wählen:</span>{' '}
      {/* Bei 320 px passt „Ausgewogen“ nicht neben Diktat und Senden: der Text
          kürzt sich, der Name für Screenreader bleibt ganz. */}
      <span className="truncate">{current.name}</span>
      <ChevronDown
        aria-hidden
        className={`h-3.5 w-3.5 shrink-0 transition-transform duration-200 motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}
      />
    </button>
  );

  const panel = isMobile ? (
    <>
      <div className="tierwahl-schleier" data-offen={open} aria-hidden="true" />
      <div
        ref={panelRef}
        role="group"
        aria-label="Modell"
        className="tierwahl-sheet"
        data-offen={open}
      >
        <AnimalWindow choices={choices} selected={selected} open={open} playing={playing} />
        <button
          type="button"
          className="tierwahl-griff"
          aria-label="Auswahl schließen"
          onClick={() => close(true)}
        >
          <span />
        </button>
        {choices.map((a) => (
          <button
            key={a.id}
            type="button"
            className="tierwahl-zeile"
            aria-pressed={a.id === selected}
            onClick={() => pick(a.id)}
          >
            <strong>{a.name}</strong>
          </button>
        ))}
      </div>
    </>
  ) : (
    <>
      {layout?.showWindow && (
        <AnimalWindow
          choices={choices}
          selected={selected}
          open={open}
          playing={null}
          style={{ left: layout.windowLeft, top: layout.edgeTop - WINDOW_HEIGHT }}
          pawStyle={{ left: layout.windowLeft, top: layout.edgeTop - 6 }}
        />
      )}
      <div
        ref={panelRef}
        role="group"
        aria-label="Modell"
        className="tierwahl-menue"
        data-offen={open && layout !== null}
        data-oben={layout?.menuTop === null}
        style={{
          gridTemplateColumns: `repeat(${choices.length}, minmax(0, 1fr))`,
          width: layout?.menuWidth ?? choices.length * TILE_WIDTH + 10,
          left: layout?.menuLeft ?? -9999,
          top: layout?.menuTop ?? undefined,
          bottom: layout?.menuBottom ?? undefined,
          maxHeight: layout?.menuMaxHeight ?? undefined,
          overflowY: layout?.menuMaxHeight == null ? undefined : 'auto',
          transformOrigin: layout?.menuTop === null ? '88% 100%' : '88% 0',
        }}
      >
        {choices.map((a) => (
          <button
            key={a.id}
            type="button"
            className={`tierwahl-kachel${playing === a.id ? ' tierwahl-spielt' : ''}`}
            aria-pressed={a.id === selected}
            onClick={() => pick(a.id)}
            onMouseEnter={() => dwell(a.id)}
            onMouseLeave={leave}
          >
            {a.figure ? (
              <AnimalFigure figure={a.figure} size={40} />
            ) : (
              <div aria-hidden="true" style={{ width: 40, height: 40 }} />
            )}
            <strong>{a.name}</strong>
          </button>
        ))}
      </div>
    </>
  );

  return (
    <>
      {trigger}
      {typeof document !== 'undefined' ? createPortal(panel, document.body) : null}
    </>
  );
});
