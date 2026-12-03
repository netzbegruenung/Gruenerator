/**
 * Ported from Bundestag Wrapped (github.com/Movm/Bundestag_Wrapped, AGPL-3.0)
 *
 * Story progress in segments (at most 10), exposed as a progressbar named
 * "Folie X von Y". Fill moves with transform, no layout work per slide.
 */
import { segmentFills } from './progress';

export function ProgressSegments({
  index,
  count,
  surface,
}: {
  index: number;
  count: number;
  surface: string;
}) {
  const label = `Folie ${index + 1} von ${count}`;
  return (
    <div
      className="wr-progress"
      data-surface={surface}
      role="progressbar"
      aria-label="Fortschritt"
      aria-valuemin={1}
      aria-valuemax={count}
      aria-valuenow={index + 1}
      aria-valuetext={label}
      title={label}
    >
      {segmentFills(index, count).map((fill, i) => (
        // eslint-disable-next-line react/no-array-index-key -- fixed-length, never reordered
        <span key={i} className="wr-progress__segment" aria-hidden="true">
          <span className="wr-progress__fill" style={{ transform: `scaleX(${fill})` }} />
        </span>
      ))}
    </div>
  );
}
