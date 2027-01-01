/**
 * Mischt Geraeusche und Musik des Friends-Films: node film/ton.mjs -> ausgabe/film-ton.wav
 * Die Klangdateien liegen nicht im Git, Bezugsquellen stehen in der README.
 */
// Eine Zeile je Geraeusch: [Zeit im Film (die lauteste Stelle), Datei, Lautstaerke 0-1, { tempo, tief (Tiefpass Hz), von, bis, pan -1..1 }]
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url)),
  OUT = path.join(HERE, '../ausgabe');
mkdirSync(OUT, { recursive: true });
const R = 48000,
  LEN = 29.6,
  dir = path.join(HERE, 'klaenge');
const E = [],
  neu = (...e) => E.push(e);
const TAPS = [3, 4, 7, 8].map((n) => `bounce on ${n}`);
let s = 0;
const schritt = (t, pan, g = 0.27) =>
  neu(t, TAPS[s % 4], g * (s++ % 2 ? 0.8 : 1), { bis: 0.16, tempo: 1.7 + 0.12 * (s % 3), pan });

const piep = (t, g, pan, hoch = 0) =>
  neu(
    t,
    'distand bird',
    g,
    hoch ? { von: 1.0, bis: 1.6, tempo: 1.62, pan } : { von: 0.15, bis: 0.75, tempo: 1.5, pan }
  );
// Groala tapst schwerer als Soli
const tapp = (t, pan, g = 0.3) =>
  neu(t, TAPS[s % 4], g * (s++ % 2 ? 0.8 : 1), {
    bis: 0.18,
    tempo: 1.2 + 0.08 * (s % 3),
    tief: 2600,
    pan,
  });
// 1 Vorspann wie im Soli-Spot
neu(0.2, 'knob clicky turn 12', 0.3, { tief: 6500 });
neu(0.85, 'plastic cascade 12', 0.17, { tief: 3500 });
for (let i = 0; i < 8; i++)
  neu(1.95 + i / 4.1, ['woosh 2', 'woosh 1', 'woosh 13'][i % 3], 0.2 + 0.05 * Math.min(i, 2), {
    pan: -0.7 + 0.05 * i,
  });
neu(2.34, 'inflatable hammer hit 2', 0.62, { tief: 6000, pan: -0.3 });
neu(2.42, 'balloon bounce 1', 0.5, { tempo: 1.25, pan: -0.2 });
neu(2.62, 'plastic cascade 1', 0.26, { tief: 5000, pan: 0.2 });
neu(2.78, 'swoosh 8', 0.26, { tempo: 0.8, pan: 0.5 });
neu(3.92, 'balloon bounce 3', 0.75, { bis: 0.4, pan: -0.4 });
neu(3.92, 'punch soft thud 10', 0.3, { tief: 900, pan: -0.4 });
neu(3.98, 'bag of mulch dropped 6', 0.13, { tief: 2600, pan: -0.4 });
piep(4.3, 0.22, -0.4);
// 2 Groala tapst herein (9 Schritte, 5,2 je Sekunde, steht bei 1,98), Soli huepft, beide winken
for (let n = 1; n <= 9; n++) tapp(4.7 + 1.981 - (9 - n) / 5.2, 0.9 - 0.05 * n);
neu(4.7 + 1.62, 'balloon bounce 1', 0.38, { tempo: 1.3, pan: -0.4 });
piep(4.7 + 1.4, 0.24, -0.4);
neu(7.35, 'woosh 1', 0.16, { pan: 0.3 });
piep(7.75, 0.2, -0.4, 1);
// 3 Schwenk zu Soli
neu(10.15, 'swoosh 3', 0.16, { pan: 0.2 });
neu(9.9 + 1.22, 'balloon bounce 1', 0.42, { tempo: 1.25, pan: 0.35 });
piep(10.95, 0.24, 0.35);
neu(12.0, 'balloon bounce 1', 0.2, { tempo: 1.7, pan: -0.4 });
piep(13.4, 0.2, 0.35, 1);
// 4 Schwenk zu Groala
neu(14.85, 'swoosh 1', 0.18, { pan: 0 });
neu(15.5, 'paper handled 6', 0.16, { tief: 5000, pan: -0.5 });
neu(16.45, 'balloon bounce 1', 0.2, { tempo: 1.7, pan: 0.3 });
neu(19.5, 'swoosh 6', 0.12, { pan: 0.4 });
// 5 Soli schleicht heran (leiser), stupst bei 22,48; Groala huepft vor Schreck
for (let n = 1; n <= 9; n++) schritt(19.7 + 0.55 + 1.857 - (9 - n) / 5.6, 0.8 - 0.05 * n, 0.17);
neu(22.48, 'balloon bounce 1', 0.4, { tempo: 1.45, pan: 0 });
neu(22.72, 'punch soft thud 10', 0.24, { tief: 1000, pan: -0.2 });
tapp(22.72, -0.2, 0.3);
piep(23.35, 0.24, 0.3);
piep(23.75, 0.2, 0.3, 1);
piep(24.1, 0.18, 0.3);
// 6 Schluss: Fahne, beide huepfen, Landung bei 26,18 auf dem Schlussakkord
neu(25.35, 'swoosh 7', 0.2, { pan: 0.7 });
neu(25.6, 'knob clicky turn 12', 0.16, { tief: 5500, bis: 0.75 });
neu(25.9, 'flag 6', 0.42, { tempo: 1.1, pan: 0.5 });
neu(25.92, 'woosh 2', 0.25, { tempo: 0.85, pan: 0.4 });
neu(26.18, 'balloon bounce 1', 0.45, { tempo: 1.15, pan: 0.2 });
tapp(26.18, -0.3, 0.4);
tapp(26.76, -0.3, 0.34);
neu(26.85, 'swoosh 2', 0.14, { tempo: 1.35 });
piep(26.95, 0.24, 0.2);
neu(27.35, 'flag 2', 0.2, { pan: 0.6 });
neu(28.35, 'flag 1', 0.17, { pan: 0.6 });
piep(28.4, 0.2, 0.2, 1);

const cache = {},
  lade = (f) =>
    (cache[f] ??= (() => {
      const b = execFileSync(
        'ffmpeg',
        ['-v', 'error', '-i', path.join(dir, f + '.wav'), '-ac', '1', '-ar', R, '-f', 'f32le', '-'],
        { maxBuffer: 1e9 }
      );
      return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
    })());
const L = new Float32Array(LEN * R),
  Re = new Float32Array(LEN * R);
for (const [t, f, g, o = {}] of E) {
  const q = lade(f),
    a = Math.round((o.von ?? 0) * R),
    b = Math.min(q.length, Math.round((o.bis ?? 99) * R)),
    v = o.tempo ?? 1;
  const x = new Float32Array(Math.floor((b - a) / v));
  for (let i = 0; i < x.length; i++) {
    const p = a + i * v,
      k = p | 0;
    x[i] = q[k] + ((q[k + 1] ?? 0) - q[k]) * (p - k);
  }
  if (o.tief) {
    const c = 1 - Math.exp((-2 * Math.PI * o.tief) / R);
    for (let r = 0; r < 2; r++) {
      let y = 0;
      for (let i = 0; i < x.length; i++) x[i] = y += c * (x[i] - y);
    }
  }
  const F = Math.min(0.03 * R, x.length / 4),
    E1 = 0.003 * R;
  for (let i = 0; i < x.length; i++) x[i] *= Math.min(1, i / E1, (x.length - i) / F);
  let m = 0,
    k = 0;
  x.forEach((w, i) => {
    if (Math.abs(w) > m) {
      m = Math.abs(w);
      k = i;
    }
  });
  const s0 = Math.round((t + 1 / 30) * R) - k,
    w = (((o.pan ?? 0) * 0.6 + 1) * Math.PI) / 4;
  for (let i = 0; i < x.length; i++) {
    const j = s0 + i;
    if (j < 0 || j >= L.length) continue;
    L[j] += (x[i] / m) * g * Math.cos(w) * 1.2;
    Re[j] += (x[i] / m) * g * Math.sin(w) * 1.2;
  }
}
// Musik: Phrase ab 5,16 s im Stueck beginnt mit dem Kick, die Schlussakkorde (29,1 s) fallen auf das Hissen der Flagge
const MUSIK = { datei: 'klaenge/Divertissement.mp3', ab: 5.1, bis: 30.05, start: 2.18 };
// Lautstaerke ueber die Filmzeit in dB: leiser Anfang wird angehoben, der laute Schluss nicht
const PEGEL = [
  [2.1, 15.5],
  [21.2, 15.5],
  [23.2, 14],
  [24.2, 8],
  [25.2, 2],
  [29.6, 2],
];
{
  const b = execFileSync(
      'ffmpeg',
      ['-v', 'error', '-i', path.join(HERE, MUSIK.datei), '-ac', '2', '-ar', R, '-f', 'f32le', '-'],
      { maxBuffer: 1e9 }
    ),
    q = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  const n = Math.round((MUSIK.bis - MUSIK.ab) * R),
    a = Math.round(MUSIK.ab * R),
    s0 = Math.round(MUSIK.start * R);
  for (let i = 0; i < n && s0 + i < L.length; i++) {
    const t = (s0 + i) / R;
    let k = 0;
    while (k < PEGEL.length - 2 && t > PEGEL[k + 1][0]) k++;
    const [t0, p] = PEGEL[k],
      [t1, r] = PEGEL[k + 1],
      g =
        10 ** ((p + (r - p) * Math.min(1, Math.max(0, (t - t0) / (t1 - t0)))) / 20) *
        Math.min(1, i / (0.02 * R), (n - i) / (0.5 * R));
    L[s0 + i] += q[(a + i) * 2] * g;
    Re[s0 + i] += q[(a + i) * 2 + 1] * g;
  }
}
let m = 0;
for (let i = 0; i < L.length; i++) m = Math.max(m, Math.abs(L[i]), Math.abs(Re[i]));
const out = Buffer.alloc(L.length * 8),
  n = 0.79 / m;
for (let i = 0; i < L.length; i++) {
  out.writeFloatLE(L[i] * n, i * 8);
  out.writeFloatLE(Re[i] * n, i * 8 + 4);
}
execFileSync(
  'ffmpeg',
  [
    '-y',
    '-v',
    'error',
    '-f',
    'f32le',
    '-ar',
    R,
    '-ac',
    '2',
    '-i',
    '-',
    '-af',
    'volume=6.6dB,alimiter=limit=0.8:attack=2:release=60:level=0',
    '-c:a',
    'pcm_s16le',
    path.join(OUT, 'film-ton.wav'),
  ],
  { input: out }
);
console.log(E.length, 'Geraeusche, Spitze vor Angleichung', m.toFixed(2));
