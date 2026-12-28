/** @jsxRuntime automatic @jsxImportSource react */

// Stand-ins for articles without a cover. Their colours are the form tokens, never hex values.
const TANNE = 'site:fill-[var(--site-format-tanne)]';
const GRUEN = 'site:fill-[var(--site-format-gruen)]';
const KLEE = 'site:fill-[var(--site-format-klee)]';
const KLEE_HELL = 'site:fill-[var(--site-format-klee-hell)]';
const MINT = 'site:fill-[var(--site-format-mint)]';
const SAND = 'site:fill-[var(--site-format-sand)]';

/** The wide one for the newest article: a bicycle on a path. */
export function BikeDrawing({ className }: { className: string }) {
  return (
    <svg
      data-article-drawing=""
      aria-hidden="true"
      viewBox="0 0 358 196"
      preserveAspectRatio="xMidYMax slice"
      className={`site:block site:bg-[var(--site-format-mint)] ${className}`}
    >
      <circle cx="286" cy="50" r="26" className={SAND} />
      <path d="M0 132C70 84 150 88 220 116C270 134 320 126 358 108V196H0Z" className={KLEE_HELL} />
      <path d="M0 154H358V196H0Z" className={GRUEN} />
      <path
        d="M10 176H348"
        fill="none"
        strokeWidth="4"
        strokeDasharray="26 18"
        className="site:stroke-[var(--site-format-sand)]"
      />
      <g
        fill="none"
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="site:stroke-[var(--site-format-tanne)]"
      >
        <circle cx="128" cy="138" r="24" />
        <circle cx="204" cy="138" r="24" />
        <path d="M128 138L148 98H188L204 138M148 98L168 138H128M168 138L188 98M140 94H156M188 98L183 84H196" />
      </g>
    </svg>
  );
}

export function TreesDrawing({ className }: { className: string }) {
  return (
    <svg
      data-article-drawing=""
      aria-hidden="true"
      viewBox="0 0 80 80"
      className={`site:bg-[var(--site-format-mint-hell)] ${className}`}
    >
      <path d="M0 60C24 50 52 50 80 60V80H0Z" className={KLEE_HELL} />
      <path
        d="M28 62V38M54 62V44"
        fill="none"
        strokeWidth="4"
        strokeLinecap="round"
        className="site:stroke-[var(--site-format-tanne)]"
      />
      <circle cx="28" cy="29" r="15" className={GRUEN} />
      <circle cx="54" cy="37" r="11" className={KLEE} />
    </svg>
  );
}

export function HousesDrawing({ className }: { className: string }) {
  return (
    <svg
      data-article-drawing=""
      aria-hidden="true"
      viewBox="0 0 80 80"
      className={`site:bg-[var(--site-format-klee-hell)] ${className}`}
    >
      <path d="M10 80V40L26 26L42 40V80Z" className={SAND} />
      <path d="M42 80V30H70V80Z" className={GRUEN} />
      <path d="M21 48h10v10H21zM21 66h10v14H21z" className={TANNE} />
      <path d="M49 38h6v8h-6zM59 38h6v8h-6zM49 54h6v8h-6zM59 54h6v8h-6z" className={MINT} />
    </svg>
  );
}
