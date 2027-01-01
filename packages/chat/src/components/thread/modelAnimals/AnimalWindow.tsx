import { type ModelAnimal, type ModelAnimalId } from '../../../lib/modelAnimals';

import { AnimalFigure } from './AnimalFigure';

/** Das Tier im 84×104-Fenster, Pfoten auf der Kante. Nur das gewählte ist oben. */
export function AnimalWindow({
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
