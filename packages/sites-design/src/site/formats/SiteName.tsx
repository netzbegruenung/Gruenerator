/** @jsxRuntime automatic @jsxImportSource react */
import { nameLines, nameUnits } from '../../model/format.js';

/**
 * The name of a form: as large as its design allows (`--site-name`) and its longest word fits
 * the column (format-name.css). In two lines, or `joined` where it runs on in one.
 */
export function SiteName({
  title,
  face,
  joined = false,
  className = '',
}: {
  title: string;
  /** The typeface, which decides how wide a letter runs. */
  face: 'heading' | 'display';
  joined?: boolean;
  className?: string;
}) {
  const lines = nameLines(title);
  const font =
    face === 'heading' ? 'site:font-heading site:font-[700]' : 'site:font-display site:text-accent';
  return (
    <div className="site-name-box">
      <h1
        data-field="site_title"
        data-name-face={face}
        data-name-units={nameUnits(lines)}
        className={`site-name site:break-words ${font} ${className}`}
      >
        {joined
          ? lines.join(' ')
          : lines.map((line, i) => (
              <span key={line + i} className="site:block">
                {i > 0 && ' '}
                {line}
              </span>
            ))}
      </h1>
    </div>
  );
}
