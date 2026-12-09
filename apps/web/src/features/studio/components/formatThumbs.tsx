import { type JSX } from 'react';

import { type StudioFormatId } from '../studioFormats';

/**
 * The miniature of each format tile: a small example design in the format's
 * proportions, so the strip shows what a format is for. Decorative (the tile's
 * text names it); the brand colours are the fixed CD values and stay the same
 * in dark mode, as a design would.
 *
 * Generated once from the design draft; edit the drawings here.
 */

export const FORMAT_THUMBS: Record<StudioFormatId, JSX.Element> = {
  sharepic: (
    <svg viewBox="0 0 80 100" className="block size-full" aria-hidden focusable="false">
      <rect width="80" height="100" fill="#005538" />
      <circle cx="68" cy="15" r="17.6" fill="#008939" opacity=".55" />
      <path d="M0 100 L0 62 Q24 45 44 65 T80 57.999 V100Z" fill="#008939" opacity=".5" />
      <g transform="rotate(-4 40 41.5)">
        <rect x="5.600" y="34" width="68.8" height="15" fill="#8ABD24" />
        <text
          x="9.728"
          y="44.8"
          fontSize="9.200"
          fontWeight="900"
          fontStyle="italic"
          fill="#005538"
          fontFamily="Raleway,system-ui,sans-serif"
        >
          MEHR BUSSE
        </text>
      </g>
      <g transform="rotate(-4 40 58.5)">
        <rect x="8" y="51" width="64" height="15" fill="#fff" />
        <text
          x="11.84"
          y="61.8"
          fontSize="9.200"
          fontWeight="900"
          fontStyle="italic"
          fill="#005538"
          fontFamily="Raleway,system-ui,sans-serif"
        >
          AUFS LAND
        </text>
      </g>
      <g transform="translate(68.8 90)">
        <g fill="#FFF17A">
          <ellipse rx="1.568" ry="5.600" transform="rotate(0)" />
          <ellipse rx="1.568" ry="5.600" transform="rotate(45)" />
          <ellipse rx="1.568" ry="5.600" transform="rotate(90)" />
          <ellipse rx="1.568" ry="5.600" transform="rotate(135)" />
        </g>
        <circle r="2.128" fill="#005538" />
      </g>
      <rect x="5.600" y="88" width="24" height="3" fill="#8ABD24" />
    </svg>
  ),
  'sharepic-hoch': (
    <svg viewBox="0 0 75 100" className="block size-full" aria-hidden focusable="false">
      <rect width="75" height="100" fill="#005538" />
      <circle cx="63.75" cy="15" r="16.5" fill="#008939" opacity=".55" />
      <path d="M0 100 L0 62 Q22.5 45 41.25 65 T75 57.999 V100Z" fill="#008939" opacity=".5" />
      <g transform="rotate(-4 37.5 41.5)">
        <rect x="5.250" y="34" width="64.5" height="15" fill="#8ABD24" />
        <text
          x="9.120"
          y="44.8"
          fontSize="8.625"
          fontWeight="900"
          fontStyle="italic"
          fill="#005538"
          fontFamily="Raleway,system-ui,sans-serif"
        >
          MEHR BUSSE
        </text>
      </g>
      <g transform="rotate(-4 37.5 58.5)">
        <rect x="7.5" y="51" width="60" height="15" fill="#fff" />
        <text
          x="11.1"
          y="61.8"
          fontSize="8.625"
          fontWeight="900"
          fontStyle="italic"
          fill="#005538"
          fontFamily="Raleway,system-ui,sans-serif"
        >
          AUFS LAND
        </text>
      </g>
      <g transform="translate(64.5 90)">
        <g fill="#FFF17A">
          <ellipse rx="1.470" ry="5.250" transform="rotate(0)" />
          <ellipse rx="1.470" ry="5.250" transform="rotate(45)" />
          <ellipse rx="1.470" ry="5.250" transform="rotate(90)" />
          <ellipse rx="1.470" ry="5.250" transform="rotate(135)" />
        </g>
        <circle r="1.995" fill="#005538" />
      </g>
      <rect x="5.250" y="88" width="22.5" height="3" fill="#8ABD24" />
    </svg>
  ),
  quadrat: (
    <svg viewBox="0 0 100 100" className="block size-full" aria-hidden focusable="false">
      <rect width="100" height="100" fill="#005538" />
      <circle cx="85" cy="15" r="22" fill="#008939" opacity=".55" />
      <path d="M0 100 L0 62 Q30 45 55.000 65 T100 57.999 V100Z" fill="#008939" opacity=".5" />
      <g transform="rotate(-4 50 39)">
        <rect x="8" y="30" width="84" height="18" fill="#8ABD24" />
        <text
          x="13.04"
          y="42.96"
          fontSize="12"
          fontWeight="900"
          fontStyle="italic"
          fill="#005538"
          fontFamily="Raleway,system-ui,sans-serif"
        >
          KLIMA JETZT
        </text>
      </g>
      <g transform="rotate(-4 47 59)">
        <rect x="12" y="50" width="70" height="18" fill="#fff" />
        <text
          x="16.2"
          y="62.96"
          fontSize="10.5"
          fontWeight="900"
          fontStyle="italic"
          fill="#005538"
          fontFamily="Raleway,system-ui,sans-serif"
        >
          STATT SPÄTER
        </text>
      </g>
      <g transform="translate(88 88)">
        <g fill="#FFF17A">
          <ellipse rx="1.680" ry="6" transform="rotate(0)" />
          <ellipse rx="1.680" ry="6" transform="rotate(45)" />
          <ellipse rx="1.680" ry="6" transform="rotate(90)" />
          <ellipse rx="1.680" ry="6" transform="rotate(135)" />
        </g>
        <circle r="2.280" fill="#005538" />
      </g>
    </svg>
  ),
  story: (
    <svg viewBox="0 0 56.25 100" className="block size-full" aria-hidden focusable="false">
      <rect width="56.25" height="100" fill="#005538" />
      <circle cx="47.812" cy="15" r="12.375" fill="#008939" opacity=".55" />
      <path d="M0 100 L0 62 Q16.875 45 30.937 65 T56.25 57.999 V100Z" fill="#008939" opacity=".5" />
      <g transform="rotate(-4 28.125 33)">
        <rect x="4" y="28" width="48.25" height="10" fill="#8ABD24" />
        <text
          x="6.895"
          y="35.2"
          fontSize="8"
          fontWeight="900"
          fontStyle="italic"
          fill="#005538"
          fontFamily="Raleway,system-ui,sans-serif"
        >
          WÄHLT
        </text>
      </g>
      <g transform="rotate(-4 28.125 45)">
        <rect x="6" y="40" width="44.25" height="10" fill="#fff" />
        <text
          x="8.655"
          y="47.2"
          fontSize="8"
          fontWeight="900"
          fontStyle="italic"
          fill="#005538"
          fontFamily="Raleway,system-ui,sans-serif"
        >
          GRÜN
        </text>
      </g>
      <rect x="11.25" y="86" width="33.75" height="6" rx="3" fill="#FFF17A" />
      <g transform="translate(47.812 10)">
        <g fill="#FFF17A">
          <ellipse rx="1.12" ry="4" transform="rotate(0)" />
          <ellipse rx="1.12" ry="4" transform="rotate(45)" />
          <ellipse rx="1.12" ry="4" transform="rotate(90)" />
          <ellipse rx="1.12" ry="4" transform="rotate(135)" />
        </g>
        <circle r="1.52" fill="#005538" />
      </g>
    </svg>
  ),
  praesentation: (
    <svg viewBox="0 0 100 56.25" className="block size-full" aria-hidden focusable="false">
      <rect width="100" height="56.25" fill="#fff" />
      <rect width="38" height="56.25" fill="#005538" />
      <g transform="translate(19 28.125)">
        <g fill="#FFF17A">
          <ellipse rx="2.520" ry="9" transform="rotate(0)" />
          <ellipse rx="2.520" ry="9" transform="rotate(45)" />
          <ellipse rx="2.520" ry="9" transform="rotate(90)" />
          <ellipse rx="2.520" ry="9" transform="rotate(135)" />
        </g>
        <circle r="3.42" fill="#005538" />
      </g>
      <text
        x="44"
        y="22"
        fontSize="6.2"
        fontWeight="900"
        fontStyle="italic"
        fill="#005538"
        fontFamily="Raleway,system-ui,sans-serif"
      >
        Unser Plan
      </text>
      <text
        x="44"
        y="31"
        fontSize="6.2"
        fontWeight="900"
        fontStyle="italic"
        fill="#008939"
        fontFamily="Raleway,system-ui,sans-serif"
      >
        für 2027
      </text>
      <rect x="44" y="38" width="40" height="2" fill="#bbb" />
      <rect x="44" y="43" width="30" height="2" fill="#ccc" />
    </svg>
  ),
  'post-landscape': (
    <svg viewBox="0 0 100 52.5" className="block size-full" aria-hidden focusable="false">
      <rect width="100" height="52.5" fill="#005538" />
      <g transform="translate(94 4.2)">
        <g fill="#FFF17A">
          <ellipse rx="7.350" ry="26.25" transform="rotate(0)" />
          <ellipse rx="7.350" ry="26.25" transform="rotate(45)" />
          <ellipse rx="7.350" ry="26.25" transform="rotate(90)" />
          <ellipse rx="7.350" ry="26.25" transform="rotate(135)" />
        </g>
        <circle r="9.975" fill="#005538" />
      </g>
      <rect x="6.125" y="10.5" width="26" height="3.937" rx="1.312" fill="#77F6A5" />
      <text
        x="6.125"
        y="26"
        fontSize="10.5"
        fontWeight="900"
        fill="#fff"
        fontFamily="Raleway,system-ui,sans-serif"
      >
        Mehr Busse
        <tspan x="6.125" dy="11.03" fill="#BEFF60">
          aufs Land
        </tspan>
      </text>
      <rect x="76.025" y="34.65" width="17.85" height="10.5" rx="1.312" fill="#fff" />
    </svg>
  ),
  'newsletter-header': (
    <svg viewBox="0 0 100 33.3" className="block size-full" aria-hidden focusable="false">
      <rect width="100" height="33.3" fill="#005538" />
      <g transform="translate(94 2.663)">
        <g fill="#FFF17A">
          <ellipse rx="4.662" ry="16.65" transform="rotate(0)" />
          <ellipse rx="4.662" ry="16.65" transform="rotate(45)" />
          <ellipse rx="4.662" ry="16.65" transform="rotate(90)" />
          <ellipse rx="4.662" ry="16.65" transform="rotate(135)" />
        </g>
        <circle r="6.327" fill="#005538" />
      </g>
      <rect x="3.885" y="6.66" width="26" height="2.497" rx="0.832" fill="#77F6A5" />
      <text
        x="3.885"
        y="17"
        fontSize="9"
        fontWeight="900"
        fill="#fff"
        fontFamily="Raleway,system-ui,sans-serif"
      >
        Grüne
        <tspan x="3.885" dy="9.45" fill="#BEFF60">
          Post
        </tspan>
      </text>
      <rect x="84.792" y="21.977" width="11.322" height="6.66" rx="0.832" fill="#fff" />
    </svg>
  ),
  'cover-wide': (
    <svg viewBox="0 0 100 38" className="block size-full" aria-hidden focusable="false">
      <rect width="100" height="38" fill="#005538" />
      <g transform="translate(94 3.04)">
        <g fill="#FFF17A">
          <ellipse rx="5.32" ry="19" transform="rotate(0)" />
          <ellipse rx="5.32" ry="19" transform="rotate(45)" />
          <ellipse rx="5.32" ry="19" transform="rotate(90)" />
          <ellipse rx="5.32" ry="19" transform="rotate(135)" />
        </g>
        <circle r="7.22" fill="#005538" />
      </g>
      <rect x="4.433" y="7.600" width="26" height="2.85" rx="0.95" fill="#77F6A5" />
      <text
        x="4.433"
        y="19"
        fontSize="9"
        fontWeight="900"
        fill="#fff"
        fontFamily="Raleway,system-ui,sans-serif"
      >
        Sommerfest
        <tspan x="4.433" dy="9.45" fill="#BEFF60">
          im Park
        </tspan>
      </text>
      <rect x="82.646" y="25.080" width="12.920" height="7.600" rx="0.95" fill="#fff" />
    </svg>
  ),
  'web-banner': (
    <svg viewBox="0 0 100 37.5" className="block size-full" aria-hidden focusable="false">
      <rect width="100" height="37.5" fill="#005538" />
      <g transform="translate(94 3)">
        <g fill="#FFF17A">
          <ellipse rx="5.250" ry="18.75" transform="rotate(0)" />
          <ellipse rx="5.250" ry="18.75" transform="rotate(45)" />
          <ellipse rx="5.250" ry="18.75" transform="rotate(90)" />
          <ellipse rx="5.250" ry="18.75" transform="rotate(135)" />
        </g>
        <circle r="7.125" fill="#005538" />
      </g>
      <rect x="4.375" y="7.5" width="26" height="2.812" rx="0.937" fill="#77F6A5" />
      <text
        x="4.375"
        y="19"
        fontSize="9"
        fontWeight="900"
        fill="#fff"
        fontFamily="Raleway,system-ui,sans-serif"
      >
        Grün für
        <tspan x="4.375" dy="9.45" fill="#BEFF60">
          Musterstadt
        </tspan>
      </text>
      <rect x="82.875" y="24.75" width="12.750" height="7.5" rx="0.937" fill="#fff" />
    </svg>
  ),
  reel: (
    <svg viewBox="0 0 56.25 100" className="block size-full" aria-hidden focusable="false">
      <rect width="56.25" height="100" fill="#12261d" />
      <circle cx="47.812" cy="15" r="12.375" fill="#008939" opacity=".55" />
      <path d="M0 100 L0 62 Q16.875 45 30.937 65 T56.25 57.999 V100Z" fill="#008939" opacity=".5" />
      <circle cx="28.125" cy="40" r="11" fill="#fff" opacity=".92" />
      <path d="M24.625 33.5 L34.125 40 L24.625 46.5Z" fill="#005538" />
      <rect x="6" y="86" width="44.25" height="2.5" rx="1.2" fill="#ffffff55" />
      <rect x="6" y="86" width="22" height="2.5" rx="1.2" fill="#8ABD24" />
      <g transform="translate(47.812 10)">
        <g fill="#FFF17A">
          <ellipse rx="1.12" ry="4" transform="rotate(0)" />
          <ellipse rx="1.12" ry="4" transform="rotate(45)" />
          <ellipse rx="1.12" ry="4" transform="rotate(90)" />
          <ellipse rx="1.12" ry="4" transform="rotate(135)" />
        </g>
        <circle r="1.52" fill="#005538" />
      </g>
    </svg>
  ),
  untertitel: (
    <svg viewBox="0 0 56.25 100" className="block size-full" aria-hidden focusable="false">
      <rect width="56.25" height="100" fill="#12261d" />
      <circle cx="47.812" cy="15" r="12.375" fill="#008939" opacity=".55" />
      <path d="M0 100 L0 62 Q16.875 45 30.937 65 T56.25 57.999 V100Z" fill="#008939" opacity=".5" />
      <circle cx="28.125" cy="34" r="9" fill="#e9c9a8" />
      <path d="M11.25 62 a16.875 22 0 0 1 33.75 0z" fill="#e9c9a8" />
      <rect x="5" y="68" width="46.25" height="12" rx="2" fill="#000" opacity=".72" />
      <text
        x="28.125"
        y="76.5"
        textAnchor="middle"
        fontSize="5.2"
        fontWeight="800"
        fill="#FFF17A"
        fontFamily="system-ui"
      >
        Wir packen
      </text>
      <text
        x="28.125"
        y="84.5"
        textAnchor="middle"
        fontSize="5.2"
        fontWeight="800"
        fill="#fff"
        fontFamily="system-ui"
        opacity="0"
      >
        x
      </text>
    </svg>
  ),
  sticker: (
    <svg viewBox="0 0 100 100" className="block size-full" aria-hidden focusable="false">
      <rect width="100" height="100" fill="#E9EEEB" />
      <g transform="translate(50 50) rotate(-8)">
        <g
          stroke="#fff"
          strokeWidth="7"
          strokeLinejoin="round"
          fill="#fff"
          style={{ filter: 'drop-shadow(0 1.5px 2px #0004)' }}
        >
          <ellipse rx="10" ry="36" transform="rotate(0)" />
          <ellipse rx="10" ry="36" transform="rotate(45)" />
          <ellipse rx="10" ry="36" transform="rotate(90)" />
          <ellipse rx="10" ry="36" transform="rotate(135)" />
          <circle r="18" />
        </g>
        <g fill="#FFF17A">
          <ellipse rx="9" ry="34" transform="rotate(0)" />
          <ellipse rx="9" ry="34" transform="rotate(45)" />
          <ellipse rx="9" ry="34" transform="rotate(90)" />
          <ellipse rx="9" ry="34" transform="rotate(135)" />
        </g>
        <circle r="16" fill="#005538" />
        <circle r="8" fill="#8ABD24" />
      </g>
    </svg>
  ),
  whiteboard: (
    <svg viewBox="0 0 100 75" className="block size-full" aria-hidden focusable="false">
      <rect width="100" height="75" fill="#f6f7f5" />
      <g fill="#c9d3cd">
        <circle cx="8" cy="8" r=".7" />
        <circle cx="8" cy="23" r=".7" />
        <circle cx="8" cy="38" r=".7" />
        <circle cx="8" cy="53" r=".7" />
        <circle cx="8" cy="68" r=".7" />
        <circle cx="24" cy="8" r=".7" />
        <circle cx="24" cy="23" r=".7" />
        <circle cx="24" cy="38" r=".7" />
        <circle cx="24" cy="53" r=".7" />
        <circle cx="24" cy="68" r=".7" />
        <circle cx="40" cy="8" r=".7" />
        <circle cx="40" cy="23" r=".7" />
        <circle cx="40" cy="38" r=".7" />
        <circle cx="40" cy="53" r=".7" />
        <circle cx="40" cy="68" r=".7" />
        <circle cx="56" cy="8" r=".7" />
        <circle cx="56" cy="23" r=".7" />
        <circle cx="56" cy="38" r=".7" />
        <circle cx="56" cy="53" r=".7" />
        <circle cx="56" cy="68" r=".7" />
        <circle cx="72" cy="8" r=".7" />
        <circle cx="72" cy="23" r=".7" />
        <circle cx="72" cy="38" r=".7" />
        <circle cx="72" cy="53" r=".7" />
        <circle cx="72" cy="68" r=".7" />
        <circle cx="88" cy="8" r=".7" />
        <circle cx="88" cy="23" r=".7" />
        <circle cx="88" cy="38" r=".7" />
        <circle cx="88" cy="53" r=".7" />
        <circle cx="88" cy="68" r=".7" />
      </g>
      <path
        d="M34 26 C46 26 46 52 58 52"
        stroke="#005538"
        strokeWidth="1.4"
        fill="none"
        strokeDasharray="3 2"
      />
      <path d="M34 26 C40 44 52 60 66 62" stroke="#005538" strokeWidth="0" fill="none" />
      <g transform="rotate(-4 22 24)">
        <rect x="8" y="12" width="28" height="26" fill="#FFF17A" />
        <rect x="11" y="18" width="18" height="2" fill="#0003" />
        <rect x="11" y="23" width="22" height="2" fill="#0003" />
      </g>
      <g transform="rotate(3 66 52)">
        <rect x="54" y="42" width="30" height="26" fill="#8ABD24" />
        <rect x="58" y="48" width="20" height="2" fill="#0004" />
        <rect x="58" y="53" width="22" height="2" fill="#0004" />
      </g>
      <g transform="rotate(-2 72 18)">
        <rect x="60" y="8" width="28" height="22" fill="#0BA1DD" />
        <rect x="64" y="14" width="18" height="2" fill="#fff9" />
      </g>
      <path d="M36 26 C60 20 56 24 60 19" stroke="#005538" strokeWidth="1.2" fill="none" />
    </svg>
  ),
};
