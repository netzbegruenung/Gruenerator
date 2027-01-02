import type { ReactNode } from 'react';

// Decorative drawings for the overview tiles. Inline instead of <img>, so that
// dark mode can recolour them through the --bild-* variables (styles.module.css).

function Drawing({ viewBox, children }: { viewBox: string; children: ReactNode }): ReactNode {
  return (
    <svg viewBox={viewBox} width="100%" height="100%" aria-hidden="true">
      {children}
    </svg>
  );
}

export function KachelTexteImChat(): ReactNode {
  return (
    <Drawing viewBox="0 0 400 220">
      <rect x="168" y="28" width="184" height="46" rx="23" fill="var(--bild-akzent, #5f8575)" />
      <rect x="190" y="42" width="138" height="7" rx="3.5" fill="var(--bild-flaeche, #ffffff)" />
      <rect x="190" y="55" width="86" height="6" rx="3.0" fill="var(--bild-mittel, #a9c3b7)" />
      <rect x="48" y="90" width="244" height="104" rx="18" fill="var(--bild-flaeche, #ffffff)" />
      <path
        transform="translate(74 117) scale(1.05)"
        d="M0-10l2.900 7.100L10 0 2.900 2.900 0 10l-2.900-7.100L-10 0l7.100-2.900z"
        fill="var(--bild-akzent, #5f8575)"
      />
      <rect x="98" y="113" width="166" height="8" rx="4.0" fill="var(--bild-linie, #dde4e1)" />
      <rect x="98" y="130" width="150" height="8" rx="4.0" fill="var(--bild-linie, #dde4e1)" />
      <rect x="98" y="147" width="166" height="8" rx="4.0" fill="var(--bild-linie, #dde4e1)" />
      <rect x="98" y="164" width="92" height="8" rx="4.0" fill="var(--bild-mittel, #a9c3b7)" />
    </Drawing>
  );
}

export function KachelPersonalisieren(): ReactNode {
  return (
    <Drawing viewBox="0 0 400 220">
      <rect x="84" y="38" width="232" height="144" rx="18" fill="var(--bild-flaeche, #ffffff)" />
      <circle cx="122" cy="76" r="22" fill="var(--bild-hell, #d5e1dc)" />
      <circle cx="122" cy="70" r="7.500" fill="var(--bild-mittel, #a9c3b7)" />
      <path d="M108.500 90a13.500 10.500 0 0 1 27 0z" fill="var(--bild-mittel, #a9c3b7)" />
      <rect x="156" y="64" width="92" height="9" rx="4.5" fill="var(--bild-mittel, #a9c3b7)" />
      <rect x="156" y="80" width="60" height="7" rx="3.5" fill="var(--bild-linie, #dde4e1)" />
      <rect x="102" y="118" width="118" height="8" rx="4.0" fill="var(--bild-linie, #dde4e1)" />
      <rect x="262" y="111" width="36" height="22" rx="11" fill="var(--bild-akzent, #5f8575)" />
      <circle cx="287" cy="122" r="8" fill="var(--bild-flaeche, #ffffff)" />
      <rect x="102" y="150" width="88" height="8" rx="4.0" fill="var(--bild-linie, #dde4e1)" />
      <rect x="262" y="143" width="36" height="22" rx="11" fill="var(--bild-hell, #d5e1dc)" />
      <circle cx="273" cy="154" r="8" fill="var(--bild-flaeche, #ffffff)" />
    </Drawing>
  );
}

export function KachelKiBilder(): ReactNode {
  return (
    <Drawing viewBox="0 0 400 220">
      <rect x="92" y="34" width="216" height="152" rx="16" fill="var(--bild-flaeche, #ffffff)" />
      <rect x="104" y="46" width="192" height="128" rx="8" fill="var(--bild-hell, #d5e1dc)" />
      <circle cx="250" cy="80" r="15" fill="var(--bild-flaeche, #ffffff)" />
      <path
        d="M104 166v-22l48-46 44 42 26-24 74 50a8 8 0 0 1-8 8H112a8 8 0 0 1-8-8z"
        fill="var(--bild-mittel, #a9c3b7)"
      />
      <circle cx="300" cy="44" r="24" fill="var(--bild-akzent, #5f8575)" />
      <path
        transform="translate(300 44) scale(1.3)"
        d="M0-10l2.900 7.100L10 0 2.900 2.900 0 10l-2.900-7.100L-10 0l7.100-2.900z"
        fill="var(--bild-flaeche, #ffffff)"
      />
    </Drawing>
  );
}

export function VideoSharepics(): ReactNode {
  return (
    <Drawing viewBox="0 0 320 180">
      <g transform="rotate(-7 132 90)">
        <rect x="90" y="36" width="84" height="104" rx="8" fill="var(--bild-flaeche, #ffffff)" />
        <rect x="99" y="45" width="66" height="50" rx="5" fill="var(--bild-hell, #d5e1dc)" />
        <rect x="99" y="105" width="50" height="6" rx="3.0" fill="var(--bild-linie, #dde4e1)" />
      </g>
      <g transform="rotate(4 188 90)">
        <rect x="142" y="28" width="94" height="122" rx="8" fill="var(--bild-mittel, #a9c3b7)" />
        <rect x="153" y="44" width="58" height="14" rx="3" fill="var(--bild-flaeche, #ffffff)" />
        <rect x="153" y="63" width="70" height="14" rx="3" fill="var(--bild-flaeche, #ffffff)" />
        <rect x="153" y="82" width="42" height="14" rx="3" fill="var(--bild-flaeche, #ffffff)" />
        <circle cx="212" cy="126" r="14" fill="var(--bild-flaeche, #ffffff)" />
      </g>
    </Drawing>
  );
}

export function VideoDokument(): ReactNode {
  return (
    <Drawing viewBox="0 0 320 180">
      <rect x="104" y="24" width="114" height="132" rx="8" fill="var(--bild-flaeche, #ffffff)" />
      <rect x="120" y="42" width="52" height="8" rx="4.0" fill="var(--bild-mittel, #a9c3b7)" />
      <rect x="120" y="62" width="82" height="6" rx="3.0" fill="var(--bild-linie, #dde4e1)" />
      <rect x="120" y="75" width="76" height="6" rx="3.0" fill="var(--bild-linie, #dde4e1)" />
      <rect x="116" y="86" width="78" height="14" rx="4" fill="var(--bild-hell, #d5e1dc)" />
      <rect x="120" y="90" width="70" height="6" rx="3.0" fill="var(--bild-mittel, #a9c3b7)" />
      <rect x="120" y="105" width="82" height="6" rx="3.0" fill="var(--bild-linie, #dde4e1)" />
      <rect x="120" y="118" width="82" height="6" rx="3.0" fill="var(--bild-linie, #dde4e1)" />
      <rect x="120" y="131" width="50" height="6" rx="3.0" fill="var(--bild-linie, #dde4e1)" />
      <g transform="translate(218 93) scale(0.45)">
        <circle r="30" fill="var(--bild-mittel, #a9c3b7)" />
        <circle cy="-8" r="10" fill="var(--bild-flaeche, #ffffff)" />
        <path d="M-18 18a18 14 0 0 1 36 0z" fill="var(--bild-flaeche, #ffffff)" />
      </g>
    </Drawing>
  );
}

export function VideoNotebooks(): ReactNode {
  return (
    <Drawing viewBox="0 0 320 180">
      <rect x="104" y="26" width="114" height="128" rx="8" fill="var(--bild-mittel, #a9c3b7)" />
      <rect x="118" y="26" width="100" height="128" rx="7" fill="var(--bild-flaeche, #ffffff)" />
      <path d="M188 26h15v33l-7.500-7-7.500 7z" fill="var(--bild-mittel, #a9c3b7)" />
      <rect x="132" y="46" width="40" height="8" rx="4.0" fill="var(--bild-mittel, #a9c3b7)" />
      <rect x="132" y="72" width="70" height="6" rx="3.0" fill="var(--bild-linie, #dde4e1)" />
      <rect x="132" y="86" width="70" height="6" rx="3.0" fill="var(--bild-linie, #dde4e1)" />
      <rect x="132" y="100" width="62" height="6" rx="3.0" fill="var(--bild-linie, #dde4e1)" />
      <rect x="132" y="114" width="44" height="6" rx="3.0" fill="var(--bild-linie, #dde4e1)" />
    </Drawing>
  );
}

export function VideoProjekte(): ReactNode {
  return (
    <Drawing viewBox="0 0 320 180">
      <path
        d="M92 52a9 9 0 0 1 9-9h40l12 13h66a9 9 0 0 1 9 9v60H92z"
        fill="var(--bild-mittel, #a9c3b7)"
      />
      <g transform="rotate(-3 160 80)">
        <rect x="106" y="50" width="104" height="70" rx="6" fill="var(--bild-flaeche, #ffffff)" />
        <rect x="118" y="62" width="44" height="6" rx="3.0" fill="var(--bild-mittel, #a9c3b7)" />
      </g>
      <rect x="92" y="78" width="136" height="70" rx="9" fill="var(--bild-hell, #d5e1dc)" />
    </Drawing>
  );
}

export function VideoBoard(): ReactNode {
  return (
    <Drawing viewBox="0 0 320 180">
      <rect x="74" y="34" width="172" height="112" rx="10" fill="var(--bild-flaeche, #ffffff)" />
      <rect x="84" y="44" width="46" height="92" rx="6" fill="var(--bild-spalte, #eef3f0)" />
      <rect x="137" y="44" width="46" height="92" rx="6" fill="var(--bild-spalte, #eef3f0)" />
      <rect x="190" y="44" width="46" height="92" rx="6" fill="var(--bild-spalte, #eef3f0)" />
      <rect x="90" y="52" width="34" height="18" rx="4" fill="var(--bild-flaeche, #ffffff)" />
      <rect x="95" y="58" width="20" height="5" rx="2.5" fill="var(--bild-linie, #dde4e1)" />
      <rect x="90" y="76" width="34" height="18" rx="4" fill="var(--bild-flaeche, #ffffff)" />
      <rect x="95" y="82" width="14" height="5" rx="2.5" fill="var(--bild-linie, #dde4e1)" />
      <rect x="196" y="52" width="34" height="18" rx="4" fill="var(--bild-hell, #d5e1dc)" />
      <rect x="201" y="58" width="18" height="5" rx="2.5" fill="var(--bild-mittel, #a9c3b7)" />
      <g transform="rotate(-6 160 66)">
        <rect x="140" y="48" width="42" height="24" rx="5" fill="var(--bild-mittel, #a9c3b7)" />
        <rect x="147" y="57" width="24" height="5" rx="2.5" fill="var(--bild-flaeche, #ffffff)" />
      </g>
    </Drawing>
  );
}

export function VideoTexteImChat(): ReactNode {
  return (
    <Drawing viewBox="0 0 320 180">
      <rect x="148" y="30" width="120" height="38" rx="19" fill="var(--bild-mittel, #a9c3b7)" />
      <rect x="166" y="46" width="84" height="6" rx="3.0" fill="var(--bild-flaeche, #ffffff)" />
      <rect x="84" y="84" width="156" height="66" rx="16" fill="var(--bild-flaeche, #ffffff)" />
      <path
        d="M106 96l2.300 5.700 5.700 2.300-5.700 2.300L106 112l-2.300-5.700L98 104l5.700-2.300z"
        fill="var(--bild-mittel, #a9c3b7)"
      />
      <rect x="122" y="101" width="98" height="6" rx="3.0" fill="var(--bild-linie, #dde4e1)" />
      <rect x="122" y="115" width="84" height="6" rx="3.0" fill="var(--bild-linie, #dde4e1)" />
      <rect x="122" y="129" width="54" height="6" rx="3.0" fill="var(--bild-linie, #dde4e1)" />
    </Drawing>
  );
}

export function VideoTerminumfrage(): ReactNode {
  return (
    <Drawing viewBox="0 0 320 180">
      <rect x="92" y="34" width="136" height="118" rx="10" fill="var(--bild-flaeche, #ffffff)" />
      <path
        d="M92 58V44a10 10 0 0 1 10-10h116a10 10 0 0 1 10 10v14z"
        fill="var(--bild-mittel, #a9c3b7)"
      />
      <rect x="104" y="70" width="25" height="18" rx="5" fill="var(--bild-spalte, #eef3f0)" />
      <rect x="133" y="70" width="25" height="18" rx="5" fill="var(--bild-hell, #d5e1dc)" />
      <rect x="162" y="70" width="25" height="18" rx="5" fill="var(--bild-spalte, #eef3f0)" />
      <rect x="191" y="70" width="25" height="18" rx="5" fill="var(--bild-spalte, #eef3f0)" />
      <rect x="104" y="96" width="25" height="18" rx="5" fill="var(--bild-hell, #d5e1dc)" />
      <rect x="133" y="96" width="25" height="18" rx="5" fill="var(--bild-spalte, #eef3f0)" />
      <rect x="162" y="96" width="25" height="18" rx="5" fill="var(--bild-mittel, #a9c3b7)" />
      <rect x="191" y="96" width="25" height="18" rx="5" fill="var(--bild-spalte, #eef3f0)" />
      <rect x="104" y="122" width="25" height="18" rx="5" fill="var(--bild-spalte, #eef3f0)" />
      <rect x="133" y="122" width="25" height="18" rx="5" fill="var(--bild-spalte, #eef3f0)" />
      <rect x="162" y="122" width="25" height="18" rx="5" fill="var(--bild-hell, #d5e1dc)" />
      <rect x="191" y="122" width="25" height="18" rx="5" fill="var(--bild-spalte, #eef3f0)" />
      <path
        d="M168.500 105l4.500 4.500 8-8.500"
        fill="none"
        stroke="var(--bild-flaeche, #ffffff)"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Drawing>
  );
}

export function VideoKalender(): ReactNode {
  return (
    <Drawing viewBox="0 0 320 180">
      <rect x="66" y="30" width="188" height="122" rx="10" fill="var(--bild-flaeche, #ffffff)" />
      <rect x="78" y="40" width="28" height="6" rx="3.0" fill="var(--bild-linie, #dde4e1)" />
      <rect x="112" y="40" width="28" height="6" rx="3.0" fill="var(--bild-linie, #dde4e1)" />
      <rect x="146" y="40" width="28" height="6" rx="3.0" fill="var(--bild-mittel, #a9c3b7)" />
      <rect x="180" y="40" width="28" height="6" rx="3.0" fill="var(--bild-linie, #dde4e1)" />
      <rect x="214" y="40" width="28" height="6" rx="3.0" fill="var(--bild-linie, #dde4e1)" />
      <rect x="76" y="54" width="32" height="90" rx="5" fill="var(--bild-spalte, #eef3f0)" />
      <rect x="110" y="54" width="32" height="90" rx="5" fill="var(--bild-spalte, #eef3f0)" />
      <rect x="144" y="54" width="32" height="90" rx="5" fill="var(--bild-spalte, #eef3f0)" />
      <rect x="178" y="54" width="32" height="90" rx="5" fill="var(--bild-spalte, #eef3f0)" />
      <rect x="212" y="54" width="32" height="90" rx="5" fill="var(--bild-spalte, #eef3f0)" />
      <rect x="79" y="66" width="26" height="22" rx="4" fill="var(--bild-hell, #d5e1dc)" />
      <rect x="113" y="100" width="26" height="30" rx="4" fill="var(--bild-hell, #d5e1dc)" />
      <rect x="147" y="62" width="26" height="18" rx="4" fill="var(--bild-hell, #d5e1dc)" />
      <rect x="215" y="112" width="26" height="22" rx="4" fill="var(--bild-hell, #d5e1dc)" />
      <g transform="rotate(-5 188 98)">
        <rect x="166" y="82" width="44" height="32" rx="6" fill="var(--bild-mittel, #a9c3b7)" />
        <rect x="173" y="91" width="28" height="5" rx="2.5" fill="var(--bild-flaeche, #ffffff)" />
        <rect x="173" y="101" width="18" height="5" rx="2.5" fill="var(--bild-flaeche, #ffffff)" />
      </g>
    </Drawing>
  );
}

export function VideoMeetings(): ReactNode {
  return (
    <Drawing viewBox="0 0 320 180">
      <rect x="78" y="30" width="120" height="46" rx="23" fill="var(--bild-mittel, #a9c3b7)" />
      <rect x="98.0" y="49.0" width="4" height="8" rx="2" fill="var(--bild-flaeche, #ffffff)" />
      <rect x="107.5" y="44.0" width="4" height="18" rx="2" fill="var(--bild-flaeche, #ffffff)" />
      <rect x="117.0" y="40.0" width="4" height="26" rx="2" fill="var(--bild-flaeche, #ffffff)" />
      <rect x="126.5" y="46.0" width="4" height="14" rx="2" fill="var(--bild-flaeche, #ffffff)" />
      <rect x="136.0" y="42.0" width="4" height="22" rx="2" fill="var(--bild-flaeche, #ffffff)" />
      <rect x="145.5" y="48.0" width="4" height="10" rx="2" fill="var(--bild-flaeche, #ffffff)" />
      <rect x="155.0" y="41.0" width="4" height="24" rx="2" fill="var(--bild-flaeche, #ffffff)" />
      <rect x="164.5" y="45.0" width="4" height="16" rx="2" fill="var(--bild-flaeche, #ffffff)" />
      <rect x="174.0" y="49.0" width="4" height="8" rx="2" fill="var(--bild-flaeche, #ffffff)" />
      <rect x="112" y="88" width="130" height="64" rx="10" fill="var(--bild-flaeche, #ffffff)" />
      <circle cx="128" cy="104" r="4.500" fill="var(--bild-mittel, #a9c3b7)" />
      <rect x="140" y="101" width="74" height="6" rx="3.0" fill="var(--bild-linie, #dde4e1)" />
      <circle cx="128" cy="121" r="4.500" fill="var(--bild-mittel, #a9c3b7)" />
      <rect x="140" y="118" width="84" height="6" rx="3.0" fill="var(--bild-linie, #dde4e1)" />
      <circle cx="128" cy="138" r="4.500" fill="var(--bild-mittel, #a9c3b7)" />
      <rect x="140" y="135" width="56" height="6" rx="3.0" fill="var(--bild-linie, #dde4e1)" />
    </Drawing>
  );
}
