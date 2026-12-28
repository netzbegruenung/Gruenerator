/** @jsxRuntime automatic @jsxImportSource react */
/**
 * The drawings of the business cards, from the design. Their colours are classes in
 * format-cards.css: the public CSP allows no `style=`.
 */
import { type ReactNode } from 'react';

function Icon({ size = 'site:size-6', children }: { size?: string; children: ReactNode }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`site:shrink-0 ${size}`}
    >
      {children}
    </svg>
  );
}

type IconProps = { size?: string };

export const PhoneIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M5 4h4l1.5 5L8 10.5a12 12 0 0 0 5.5 5.5L15 13.5l5 1.5v4a1.5 1.5 0 0 1-1.6 1.5C10.5 20 4 13.5 3.5 5.6A1.5 1.5 0 0 1 5 4z" />
  </Icon>
);

export const MailIcon = (props: IconProps) => (
  <Icon {...props}>
    <rect x="3" y="5" width="18" height="14" rx="3" />
    <path d="M4 7.5l8 6 8-6" />
  </Icon>
);

export const PinIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M12 21.5C17 16 19 13 19 9.5a7 7 0 0 0-14 0C5 13 7 16 12 21.5z" />
    <circle cx="12" cy="9.5" r="2.5" />
  </Icon>
);

export const QrIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2.5v2.5H14zM18 18h2v2h-2z" />
  </Icon>
);

/** Hills with turbines: `hoch` under the name on a phone, `quer` behind the whole wide card. */
export function CardMotif({
  shape,
  fit = 'slice',
}: {
  shape: 'hoch' | 'quer';
  fit?: 'meet' | 'slice';
}) {
  if (shape === 'hoch')
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 390 330"
        preserveAspectRatio={`xMidYMax ${fit}`}
        className="site-motif site-motif-hoch"
      >
        <circle cx="300" cy="92" r="46" className="site-motif-sun" />
        <path
          d="M-1400 236H-200C-60 190 60 176 190 204C300 228 400 200 600 176H1800V330H-1400Z"
          className="site-motif-far"
        />
        <g className="site-motif-turbines">
          <path d="M176 262V108" strokeWidth="6.5" />
          <path d="M176 108L185 36M176 108L234 151M176 108L109 136" strokeWidth="5.5" />
          <path d="M78 236V160" strokeWidth="4" />
          <path d="M78 160L72 119M78 160L117 176M78 160L51 192" strokeWidth="3.5" />
        </g>
        <path
          d="M-1400 300H-200C-60 256 60 244 190 272C300 294 400 280 600 250H1800V332H-1400Z"
          className="site-motif-near"
        />
      </svg>
    );
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 880 569"
      preserveAspectRatio={`xMidYMax ${fit}`}
      className="site-motif site-motif-quer"
    >
      <circle cx="728" cy="142" r="66" className="site-motif-sun" />
      <path
        d="M0 346C170 270 330 262 500 300C650 334 770 306 880 262V569H0Z"
        className="site-motif-far"
      />
      <g className="site-motif-turbines">
        <path d="M588 352V152" strokeWidth="8" />
        <path d="M588 152L600 58M588 152L664 209M588 152L501 189" strokeWidth="7" />
        <g className="site-motif-small">
          <path d="M474 326V222" strokeWidth="5" />
          <path d="M474 222L466 166M474 222L527 244M474 222L437 266" strokeWidth="4.5" />
        </g>
      </g>
      <path
        d="M0 352C190 326 370 360 540 392C670 416 790 398 880 366V569H0Z"
        className="site-motif-near"
      />
    </svg>
  );
}
