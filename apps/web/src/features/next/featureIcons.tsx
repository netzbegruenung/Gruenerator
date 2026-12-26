/** Line icons of the tiles. `.next-acc` is grey and turns green with the selection. */
export function CutIcon() {
  return (
    <svg
      className="next-art"
      viewBox="0 0 64 64"
      fill="none"
      stroke="#F5F1E9"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect className="next-acc" x="5" y="17" width="22" height="30" rx="7" />
      <path d="M13 26.5v11l8.5 -5.5z" fill="#131418" />
      <rect x="37" y="18.25" width="21" height="27.5" rx="6" />
      <path d="M32 7V57" strokeDasharray="4 6" />
    </svg>
  );
}

export function MicIcon() {
  return (
    <svg
      className="next-art"
      viewBox="0 0 64 64"
      fill="none"
      stroke="#F5F1E9"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect className="next-acc" x="22" y="6" width="20" height="33" rx="10" />
      <path d="M13 29a19 19 0 0 0 38 0M32 48V57M23 57H41" />
    </svg>
  );
}

export function CalendarIcon() {
  return (
    <svg
      className="next-art"
      viewBox="0 0 64 64"
      fill="none"
      stroke="#F5F1E9"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="8" y="12" width="48" height="45" rx="9" />
      <path d="M8 25H56M21 7V16M43 7V16" />
      <circle className="next-acc" cx="32" cy="41" r="10" />
      <path d="M27.5 41.3l3.2 3.2l6 -6.6" stroke="#131418" />
    </svg>
  );
}
