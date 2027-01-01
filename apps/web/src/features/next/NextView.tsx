import { type EarlyAccessFeature } from '@gruenerator/contracts';
import { announce, Button } from '@gruenerator/ui';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

import { type NextFeature } from './nextFeatures';
import { CargoBike } from './scene/CargoBike';
import { flyBike, flyBoth, flyShip, isMotionReduced } from './scene/flight';
import { RocketShip } from './scene/RocketShip';
import { SceneEffects } from './scene/SceneEffects';
import { Starfield } from './scene/Starfield';

import './next.css';

interface NextViewProps {
  /** What is offered at the moment. */
  features: readonly NextFeature[];
  /** What the person has asked for and nobody has granted yet. */
  requested: readonly EarlyAccessFeature[];
  granted: readonly EarlyAccessFeature[];
  /** Saves the whole selection. Throws when that fails. */
  onRequest: (features: EarlyAccessFeature[]) => Promise<void>;
}

/** The sky and the two vehicles, around whatever the page shows. */
export function NextScene({
  lead = 'Wähle, was du vor allen anderen testen willst.',
  children,
}: {
  lead?: string;
  children: ReactNode;
}) {
  const page = useRef<HTMLDivElement>(null);

  // The layers of the sky follow the pointer a little.
  useEffect(() => {
    const el = page.current;
    if (!el) return;
    const look = (event: PointerEvent) => {
      if (isMotionReduced()) return;
      const box = el.getBoundingClientRect();
      const ratio = (value: number) => (value * 2 - 1).toFixed(3);
      el.style.setProperty('--next-mx', ratio((event.clientX - box.left) / box.width));
      el.style.setProperty('--next-my', ratio((event.clientY - box.top) / box.height));
    };
    el.addEventListener('pointermove', look);
    return () => el.removeEventListener('pointermove', look);
  }, []);

  const start = (fly: (el: HTMLElement) => void) => () => {
    if (page.current) fly(page.current);
  };

  return (
    <div ref={page} className="next-page min-h-dvh">
      <Starfield />
      <SceneEffects />
      <div className="next-ship">
        <div className="next-flight">
          <div className="next-cruise">
            <button
              type="button"
              className="next-fly"
              onClick={start(flyShip)}
              aria-label="Raumschiff Next 01 losfliegen lassen"
            >
              <RocketShip />
            </button>
          </div>
        </div>
      </div>
      <div className="next-bike">
        <div className="next-flight">
          <div className="next-ride">
            <button
              type="button"
              className="next-fly"
              onClick={start(flyBike)}
              aria-label="Lastenrad losfliegen lassen"
            >
              <CargoBike />
            </button>
          </div>
        </div>
      </div>
      <div className="next-content">
        <h1 className="next-title">Next</h1>
        <p className="next-lead">{lead}</p>
        {children}
      </div>
    </div>
  );
}

function Check({ isOn }: { isOn: boolean }) {
  return (
    <svg className="next-check" viewBox="0 0 28 28" aria-hidden="true">
      <circle cx="14" cy="14" r="12" fill="none" stroke="#8d9098" strokeWidth="2" />
      {isOn && (
        <>
          <circle cx="14" cy="14" r="13" fill="#8AC9B0" />
          <path
            d="M8.5 14.5l4 4l7.5 -8.5"
            fill="none"
            stroke="#123624"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      )}
    </svg>
  );
}

function TileContent({ feature, isGranted }: { feature: NextFeature; isGranted: boolean }) {
  return (
    <>
      <feature.Icon />
      <span className="next-tile-text">
        <strong>{feature.title}</strong>
        <span>{isGranted ? 'Freigeschaltet' : feature.sentence}</span>
      </span>
    </>
  );
}

const SAVE_FAILED = 'Das hat nicht geklappt. Bitte versuch es noch einmal.';

type Phase = 'choosing' | 'saving' | 'listed' | 'withdrawn';

export default function NextView({ features, requested, granted, onRequest }: NextViewProps) {
  const [selected, setSelected] = useState<ReadonlySet<EarlyAccessFeature>>(new Set(requested));
  const [phase, setPhase] = useState<Phase>(requested.length > 0 ? 'listed' : 'choosing');
  const [hasFailed, setHasFailed] = useState(false);
  const foot = useRef<HTMLDivElement>(null);

  const open = features.filter(({ id }) => !granted.includes(id));
  const selection = open.map(({ id }) => id).filter((id) => selected.has(id));
  const hasRequests = open.some(({ id }) => requested.includes(id));
  // Nothing selected is an answer too, once there is a request to take back.
  const isWithdrawal = selection.length === 0 && hasRequests;

  const toggle = (id: EarlyAccessFeature) => {
    setSelected((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
    setPhase('choosing');
    setHasFailed(false);
  };

  /** The control that was pressed goes away; the keyboard stays in its place. */
  const show = (next: Phase) => {
    setPhase(next);
    foot.current?.focus();
  };

  const submit = async () => {
    setPhase('saving');
    setHasFailed(false);
    try {
      await onRequest(selection);
    } catch {
      setPhase('choosing');
      setHasFailed(true);
      announce(SAVE_FAILED, 'assertive');
      return;
    }
    show(isWithdrawal ? 'withdrawn' : 'listed');
    const page = foot.current?.closest<HTMLElement>('.next-page');
    if (page && !isWithdrawal) flyBoth(page);
  };

  if (features.length === 0) {
    return (
      <NextScene lead="Gerade gibt es nichts zum Vorabtesten. Schau später wieder vorbei.">
        {null}
      </NextScene>
    );
  }

  const isListed = phase === 'listed' && hasRequests;
  return (
    <NextScene>
      <div className="next-tiles" data-count={features.length}>
        {features.map((feature) =>
          granted.includes(feature.id) ? (
            <Link key={feature.id} to={feature.path} className="next-tile" data-on="true">
              <TileContent feature={feature} isGranted />
              <Check isOn />
            </Link>
          ) : (
            <button
              key={feature.id}
              type="button"
              className="next-tile"
              data-on={selected.has(feature.id)}
              aria-pressed={selected.has(feature.id)}
              disabled={phase === 'saving'}
              onClick={() => toggle(feature.id)}
            >
              <TileContent feature={feature} isGranted={false} />
              <Check isOn={selected.has(feature.id)} />
            </button>
          )
        )}
      </div>
      <div ref={foot} className="next-foot" tabIndex={-1}>
        <div role="status" className="next-status">
          {isListed && (
            <p>
              <strong>Du bist auf der Liste.</strong> Wir schreiben dir, sobald wir dich
              freischalten.
            </p>
          )}
          {phase === 'withdrawn' && <p>Deine Anfrage ist zurückgezogen.</p>}
        </div>
        {isListed ? (
          <button type="button" className="next-again" onClick={() => show('choosing')}>
            Auswahl ändern
          </button>
        ) : (
          open.length > 0 && (
            <Button
              variant="brand"
              size="brand"
              className="next-submit"
              disabled={phase === 'saving' || (selection.length === 0 && !isWithdrawal)}
              onClick={() => void submit()}
            >
              {isWithdrawal ? 'Anfrage zurückziehen' : 'Vorabzugang anfragen'}
            </Button>
          )
        )}
        {hasFailed && <p className="next-error">{SAVE_FAILED}</p>}
      </div>
    </NextScene>
  );
}
