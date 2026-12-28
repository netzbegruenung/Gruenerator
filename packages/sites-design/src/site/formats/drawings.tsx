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
export function CardMotif({ shape }: { shape: 'hoch' | 'quer' }) {
  if (shape === 'hoch')
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 390 330"
        preserveAspectRatio="xMidYMax meet"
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
      preserveAspectRatio="xMidYMax slice"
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

export const DownloadIcon = (props: IconProps) => (
  <Icon {...props}>
    <path d="M12 3v13M5.5 10l6.5 6.5 6.5-6.5M4 21h16" />
  </Icon>
);

/** Stands in for a photo on „Bild“. Its ids may appear once per page. */
export function Landscape() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 800 844"
      preserveAspectRatio="xMidYMid slice"
      className="site:size-full"
    >
      <defs>
        <linearGradient id="vfHimmel" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className="site-land-stop-sky" />
          <stop offset=".3" className="site-land-stop-mint" />
          <stop offset=".55" className="site-land-stop-sand" />
        </linearGradient>
        <radialGradient id="vfSonne">
          <stop offset="0" className="site-land-stop-white" stopOpacity=".95" />
          <stop offset=".35" className="site-land-stop-sand" stopOpacity=".6" />
          <stop offset="1" className="site-land-stop-sand" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="vfDunst" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className="site-land-stop-sand" stopOpacity="0" />
          <stop offset="1" className="site-land-stop-sand" stopOpacity=".55" />
        </linearGradient>
        <g id="vfRad" strokeLinecap="round">
          <path d="M0 0V96" strokeWidth="3.4" />
          <path d="M0 0L6 -52M0 0L43 31M0 0L-47 23" strokeWidth="3" />
        </g>
        <g id="vfBaum">
          <path d="M-1.500 0h3v-14h-3z" />
          <path d="M0 -46C9 -38 11 -24 9 -14C6 -8 -6 -8 -9 -14C-11 -24 -9 -38 0 -46z" />
        </g>
      </defs>
      <path d="M0 0H800V844H0Z" fill="url(#vfHimmel)" />
      <circle cx="452" cy="236" r="200" fill="url(#vfSonne)" />
      <circle cx="452" cy="236" r="46" className="site-land-white" />
      <path
        d="M0 330C90 292 170 300 250 318C340 338 400 286 490 290C590 294 660 330 800 296V520H0Z"
        className="site-land-mint"
      />
      <path
        d="M0 330C90 292 170 300 250 318C340 338 400 286 490 290C590 294 660 330 800 296V430H0Z"
        fill="url(#vfDunst)"
      />
      <g className="site-land-turbines">
        <use href="#vfRad" transform="translate(300 252) scale(.8)" />
        <use href="#vfRad" transform="translate(352 262) scale(.58)" />
        <use href="#vfRad" transform="translate(664 246) scale(.8)" />
        <use href="#vfRad" transform="translate(120 238) scale(.8)" />
      </g>
      <path
        d="M0 392C120 340 210 356 310 384C400 408 470 352 570 350C660 348 720 384 800 372V600H0Z"
        className="site-land-klee-hell"
      />
      <path
        d="M0 392C120 340 210 356 310 384C400 408 470 352 570 350C660 348 720 384 800 372V500H0Z"
        fill="url(#vfDunst)"
        opacity=".7"
      />
      <g className="site-land-klee">
        <use href="#vfBaum" transform="translate(496 372) scale(.6)" />
        <use href="#vfBaum" transform="translate(510 368) scale(.75)" />
        <use href="#vfBaum" transform="translate(526 364) scale(.6)" />
        <use href="#vfBaum" transform="translate(230 372) scale(.6)" />
        <use href="#vfBaum" transform="translate(244 376) scale(.72)" />
        <use href="#vfBaum" transform="translate(690 372) scale(.7)" />
        <use href="#vfBaum" transform="translate(60 380) scale(.7)" />
      </g>
      <path
        d="M0 452C110 420 220 404 330 440C430 472 520 432 620 420C700 410 750 428 800 440V700H0Z"
        className="site-land-klee"
      />
      <g className="site-land-gruen">
        <use href="#vfBaum" transform="translate(258 432) scale(1)" />
        <use href="#vfBaum" transform="translate(278 436) scale(1.300)" />
        <use href="#vfBaum" transform="translate(300 442) scale(1.050)" />
        <use href="#vfBaum" transform="translate(552 442) scale(1.200)" />
        <use href="#vfBaum" transform="translate(574 438) scale(.95)" />
        <use href="#vfBaum" transform="translate(130 432) scale(1.200)" />
        <use href="#vfBaum" transform="translate(716 428) scale(1.200)" />
      </g>
      <path
        d="M0 540C140 486 260 496 380 528C500 560 620 506 800 520V844H0Z"
        className="site-land-gruen"
      />
      <path
        d="M430 846C390 760 470 700 430 640C404 600 380 574 408 534C412 540 418 542 424 544C408 580 440 604 470 646C516 710 470 770 540 846Z"
        className="site-land-klee-hell"
        opacity=".7"
      />
      <path
        d="M0 640C120 596 220 616 330 668C360 690 380 760 360 844H0Z"
        className="site-land-dunkel"
      />
      <path
        d="M800 600C680 596 590 640 560 700C540 750 560 800 580 844H800Z"
        className="site-land-dunkel"
      />
    </svg>
  );
}
