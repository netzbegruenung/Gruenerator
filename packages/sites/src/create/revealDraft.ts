import { type SiteContentDraft } from '@gruenerator/contracts';
import { useEffect, useRef, useState } from 'react';

/** Draft keys in page order (the order the model writes them), with the block each one fills. */
export const DRAFT_SECTIONS = [
  ['hero', 'hero'],
  ['about', 'about'],
  ['hero_image', 'heroImage'],
  ['themes', 'themes'],
  ['actions', 'actions'],
  ['contact', 'contact'],
] as const;

type SectionKey = (typeof DRAFT_SECTIONS)[number][0];

const stock = (file: string) => `/api/image-picker/stock-image/${file}`;

/** Pictures for the sample topics, from the stock catalog the site generation picks from. */
const SAMPLE_IMAGES = [
  'diogo-ferrer-Ue8fAd5DXnY-unsplash.jpg',
  'tobias-wilden-4453DIQWtsQ-unsplash.jpg',
  'gabriele-romano-2CL0bDDWxpE-unsplash.jpg',
].map(stock);

const SAMPLE_TOPICS = ['Klima und Umwelt', 'Bezahlbares Wohnen', 'Starke Gemeinschaft'];

/**
 * The page the phone shows while the person types: a fixed sample of what they will get, not a
 * reading of their text. After sending, the real page replaces it block by block.
 */
export function sampleDraft(name: string | null): SiteContentDraft {
  return {
    hero: { heading: name?.trim() || 'Dein Name', text: 'Gemeinsam vor Ort' },
    about: {
      title: 'Über mich',
      content:
        'Hier stellst du dich vor: wer du bist, was dich antreibt und wofür du dich vor Ort einsetzt.',
    },
    themes: SAMPLE_TOPICS.map((title, i) => ({
      title,
      content: 'Hier beschreibst du, was du dafür anpacken willst.',
      imageUrl: SAMPLE_IMAGES[i],
    })),
    actions: [
      // A megaphone at a demonstration, and a market stall for the dates.
      { text: 'Mach mit', imageUrl: stock('colin-lloyd-gcfvs__17dw-unsplash.jpg') },
      {
        text: 'Komm zu meinen Terminen',
        imageUrl: stock('inigo-de-la-maza-s285sDw5Ikc-unsplash.jpg'),
      },
    ],
    contact: { title: 'Schreib mir' },
  };
}

/** The last section the model has reached; -1 before the first. */
export function reachedIndex(draft: SiteContentDraft | null): number {
  let reached = -1;
  DRAFT_SECTIONS.forEach(([key], i) => {
    if (draft?.[key] !== undefined) reached = i;
  });
  return reached;
}

function take<K extends SectionKey>(out: SiteContentDraft, from: SiteContentDraft, key: K) {
  if (from[key] !== undefined) out[key] = from[key];
}

/** The model's sections up to and with `upTo`: the blocks the page shows so far. */
export function insertedDraft(model: SiteContentDraft | null, upTo: number): SiteContentDraft {
  const out: SiteContentDraft = {};
  if (model) DRAFT_SECTIONS.forEach(([key], i) => i <= upTo && take(out, model, key));
  return out;
}

const filled = (url: string | undefined) => Boolean(url?.trim());

/** Whether every picture a section carries has been chosen (sections without one: yes). */
export function picturesChosen(model: SiteContentDraft, key: SectionKey): boolean {
  if (key === 'hero_image') return filled(model.hero_image?.imageUrl);
  if (key === 'themes') return (model.themes ?? []).every((t) => filled(t.imageUrl));
  if (key === 'actions') return (model.actions ?? []).every((a) => filled(a.imageUrl));
  if (key === 'contact') return filled(model.contact?.backgroundImageUrl);
  return true;
}

/**
 * How long each block stays in front: the same for every block, the last one included, so the
 * page is read at one steady pace however fast the model writes.
 */
export const DWELL_MS = 3000;
const DWELL_REDUCED_MS = 300;
const DONE = DRAFT_SECTIONS.length;

/**
 * The page's own pace, decoupled from the model's: blocks come in one at a time, each only when it
 * is final (its text written, the model on to a later one or done, and its pictures chosen or the
 * run `complete`), each in front for `DWELL_MS`. A section the model leaves out is skipped.
 * `inserted`: the last block on the page, -1 before the first. `caughtUp`: the run is complete,
 * every block is in and the last one has had its time too. `active` false empties the page for the next run.
 */
export function useRevealPace(
  model: SiteContentDraft | null,
  s: { textDone: boolean; complete: boolean; active: boolean }
): { inserted: number; caughtUp: boolean } {
  const [inserted, setInserted] = useState(-1);
  const [wasActive, setWasActive] = useState(s.active);
  const shownAt = useRef(0);
  const reached = reachedIndex(model);

  if (s.active !== wasActive) {
    setWasActive(s.active);
    if (!s.active) setInserted(-1);
  }

  const next = DRAFT_SECTIONS.findIndex(
    ([key], i) => i > inserted && i <= reached && model?.[key] !== undefined
  );
  const nextKey = next >= 0 ? DRAFT_SECTIONS[next]?.[0] : undefined;
  // After the last block one more step, so it stays in front as long as the others.
  const step = next >= 0 ? next : s.complete && inserted >= 0 && inserted < DONE ? DONE : -1;
  const ready =
    step === DONE ||
    (model !== null &&
      nextKey !== undefined &&
      (s.textDone || s.complete || reached > next) &&
      (s.complete || picturesChosen(model, nextKey)));

  useEffect(() => {
    if (!s.active || !ready) return;
    const reduce =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const wait = Math.max(0, shownAt.current + (reduce ? DWELL_REDUCED_MS : DWELL_MS) - Date.now());
    const timer = window.setTimeout(() => {
      shownAt.current = Date.now();
      setInserted(step);
    }, wait);
    return () => window.clearTimeout(timer);
  }, [s.active, ready, step]);

  return {
    inserted: Math.min(inserted, DONE - 1),
    caughtUp: s.complete && (inserted === DONE || reached < 0),
  };
}
