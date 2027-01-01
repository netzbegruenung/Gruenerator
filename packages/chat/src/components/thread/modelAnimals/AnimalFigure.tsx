import { ANIMAL_SVG_INNER, type ModelAnimalFigure } from '../../../lib/modelAnimals';

/** Ein Tier der Modellauswahl. Der Inhalt ist eine feste Konstante, kein Nutzertext. */
export function AnimalFigure({ figure, size }: { figure: ModelAnimalFigure; size: number }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 120 120"
      width={size}
      height={size}
      className="block"
      dangerouslySetInnerHTML={{ __html: ANIMAL_SVG_INNER[figure] }}
    />
  );
}
