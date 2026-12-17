/**
 * Die Tiere der Modellauswahl, Pfade wörtlich aus dem Entwurf „Modellauswahl
 * mit Tieren“ (D2b). Die Klassen `f-lid`, `u-kopf`, `h-ohr2` und `w-kopf` tragen
 * die Gesten in `animalModelPicker.css` — beim Nachzeichnen erhalten.
 */

interface FigureProps {
  size: number;
}

const MIRROR = 'matrix(-1 0 0 1 120 0)';

export function Frosch({ size }: FigureProps) {
  const eye = (
    <>
      <circle cx="34" cy="38" r="12" fill="#ffe14d" />
      <ellipse cx="35" cy="38" rx="8" ry="5.5" fill="#1a332a" />
      <circle cx="38" cy="35.5" r="2" fill="#fff" />
      <path
        className="f-lid"
        d="M20.5 24.5h27v27h-27Z"
        fill="#4f9430"
        style={{ clipPath: 'circle(13px at 13.5px 13.5px)' }}
      />
      <path d="M21 50C14 56 11 64 11 73c6-4 11-11 14-20Z" fill="#2c6a1b" />
      <circle cx="54" cy="60" r="1.8" fill="#2c6a1b" />
    </>
  );
  return (
    <svg aria-hidden="true" viewBox="0 0 120 120" width={size} height={size} className="block">
      <path d="M16 120C16 98 34 86 60 86s44 12 44 34Z" fill="#3c8526" />
      <path d="M34 120c2-14 12-22 26-22s24 8 26 22Z" fill="#dcebb4" />
      <circle cx="34" cy="38" r="18" fill="#62b03c" />
      <g transform={MIRROR}>
        <circle cx="34" cy="38" r="18" fill="#62b03c" />
      </g>
      <path
        d="M60 36c32 0 49 18 49 36 0 19-22 29-49 29S11 91 11 72c0-18 17-36 49-36Z"
        fill="#62b03c"
      />
      <path d="M16 82c8 12 25 19 44 19s36-7 44-19c-10 7-26 11-44 11s-34-4-44-11Z" fill="#dcebb4" />
      {eye}
      <g transform={MIRROR}>{eye}</g>
      <path
        d="M27 74c10 8 21 11 33 11s23-3 33-11"
        fill="none"
        stroke="#24591a"
        strokeWidth="3.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function Fuchs({ size }: FigureProps) {
  const ear = (
    <g>
      <path d="M16 56 19 12c.3-4 4.5-5.5 7.5-3L56 34Z" fill="#e8782a" />
      <path d="M24 44 26 21l17 14Z" fill="#4a2c1e" />
    </g>
  );
  const cheek = (
    <path
      d="M15.5 56C17 68 25 79 35 88c11 10 18 18 25 18V92c-2-12-8-19-17-24-9-4-20-5-27.5-12Z"
      fill="#f8f4ec"
    />
  );
  return (
    <svg aria-hidden="true" viewBox="0 0 120 120" width={size} height={size} className="block">
      <path d="M20 120c0-20 16-34 40-34s40 14 40 34Z" fill="#c45d1c" />
      <path d="M40 120c2-12 8-24 20-24s18 12 20 24Z" fill="#f8f4ec" />
      <g className="u-kopf">
        {ear}
        <g transform={MIRROR}>{ear}</g>
        <path
          d="M60 106c-7 0-14-8-25-18C22 76 12 63 17 48c5-14 25-20 43-20s38 6 43 20c5 15-5 28-18 40-11 10-18 18-25 18Z"
          fill="#e8782a"
        />
        {cheek}
        <g transform={MIRROR}>{cheek}</g>
        <ellipse cx="41" cy="62" rx="4.8" ry="5.8" fill="#2a1a14" />
        <circle cx="42.8" cy="59.8" r="1.6" fill="#fff" />
        <ellipse cx="79" cy="62" rx="4.8" ry="5.8" fill="#2a1a14" />
        <circle cx="77.2" cy="59.8" r="1.6" fill="#fff" />
        <ellipse cx="60" cy="97" rx="8" ry="6" fill="#2a1a14" />
      </g>
    </svg>
  );
}

export function Hase({ size }: FigureProps) {
  const ear = (
    <>
      <path d="M50 58C34 46 27 20 34 4c1-2.5 4-2.5 5.5-.5C50 16 58 38 57 56Z" fill="#c39a62" />
      <path d="M48 50C38 40 33 24 36 12c8 10 14 24 15 38Z" fill="#e9bfa6" />
      <path
        d="M31.6 16C31.8 11 32.6 7 34 4c1-2.5 4-2.5 5.5-.5 3 3.6 5.6 7.6 7.8 12-5-2.5-10.5-2.5-15.7.5Z"
        fill="#2e2620"
      />
    </>
  );
  const half = (
    <>
      <path d="M60 84c-4-6-12-7-18-3-5 4-5 12 0 17 5 4 11 7 18 7Z" fill="#f8f4ec" />
      <circle cx="41" cy="70" r="8" fill="#f3e2bd" />
      <circle cx="41.5" cy="70" r="5.8" fill="#2a1a14" />
      <circle cx="43.6" cy="67.6" r="1.9" fill="#fff" />
      <path d="M46 91 27 88M46 95l-18 4" stroke="#6d5233" strokeWidth="1.6" strokeLinecap="round" />
    </>
  );
  return (
    <svg aria-hidden="true" viewBox="0 0 120 120" width={size} height={size} className="block">
      <path d="M26 120c0-18 14-30 34-30s34 12 34 30Z" fill="#a9824f" />
      <path d="M44 120c1-12 7-20 16-20s15 8 16 20Z" fill="#f8f4ec" />
      <g>{ear}</g>
      <g transform={MIRROR}>
        <g className="h-ohr2">{ear}</g>
      </g>
      <path
        d="M60 46c20 0 31 13 31 29 0 18-14 30-31 30S29 93 29 75c0-16 11-29 31-29Z"
        fill="#c39a62"
      />
      {half}
      <g transform={MIRROR}>{half}</g>
      <path d="M53.5 82h13c0 4-3 7-6.5 7s-6.5-3-6.5-7Z" fill="#a14f3f" />
      <path d="M60 89v5" stroke="#6d5233" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function Wisent({ size }: FigureProps) {
  const horn = (
    <>
      <path d="M33 66C22 62 13 66 9 74c8 5 18 5 26 0Z" fill="#5a3520" />
      <path d="M40 58C22 62 8 50 13 28c.6-2 3-2 3.7-.2C20 39 28 43 42 42Z" fill="#efe7da" />
      <path
        d="M12.6 36c-.5-3-.3-5.5.4-8 .6-2 3-2 3.7-.2 1.2 3 2.6 5.6 4.3 7.7-3-.8-5.8-.6-8.4.5Z"
        fill="#3a2a20"
      />
    </>
  );
  const face = (
    <>
      <ellipse cx="53.5" cy="94" rx="3" ry="2.3" fill="#120b07" />
      <ellipse cx="43.5" cy="70" rx="4.6" ry="5" fill="#120b07" />
      <circle cx="45.2" cy="68" r="1.6" fill="#fff" />
      <path
        d="M36.5 64c4-3.5 9-3.5 12.5-.5"
        stroke="#7c4b2a"
        strokeWidth="2.6"
        fill="none"
        strokeLinecap="round"
      />
    </>
  );
  return (
    <svg aria-hidden="true" viewBox="0 0 120 120" width={size} height={size} className="block">
      <path d="M4 120C2 66 22 14 60 14s58 52 56 106Z" fill="#9a6238" />
      <path d="M18 120c-1-38 14-74 42-74s43 36 42 74Z" fill="#7c4b2a" />
      <g className="w-kopf">
        {horn}
        <g transform={MIRROR}>{horn}</g>
        <path
          d="M60 38c20 0 28 11 27 28-1 22-10 44-27 44S34 88 33 66c-1-17 7-28 27-28Z"
          fill="#4b2d1c"
        />
        <path d="M46 104c2 8 7 14 14 16 7-2 12-8 14-16Z" fill="#33200f" />
        <path d="M60 82c13 0 20 6 20 14s-8 14-20 14-20-6-20-14 7-14 20-14Z" fill="#d9c3a6" />
        <path d="M60 86c10 0 15 4 15 9.5S68 105 60 105s-15-4-15-9.5S50 86 60 86Z" fill="#3a261a" />
        {face}
        <g transform={MIRROR}>{face}</g>
        <path
          d="M34 46c2-16 14-24 26-24s24 8 26 24c-3 5-7 6-10 4-1 7-6 10-10 7-2 5-10 5-12 0-4 3-9 0-10-7-3 2-7 1-10-4Z"
          fill="#6b3f23"
        />
      </g>
    </svg>
  );
}
