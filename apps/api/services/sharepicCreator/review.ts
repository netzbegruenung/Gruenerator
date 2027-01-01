/**
 * Free-text sharepic creator — the vision check (experimental).
 *
 * Gemma 4 on Melious looks at the draft as the canvas editor rendered it and
 * answers with a short list of problems plus patch operations against the
 * spec. The patch vocabulary is deliberately small (text, zone, removal,
 * photo layout, colour): the review corrects a draft, it does not redesign it.
 */
import {
  type SharepicItem,
  type SharepicReviewMode,
  type SharepicReviewResponse,
  type SharepicSlide,
  type SharepicSpec,
  sharepicPatchOpSchema,
  sharepicReviewResponseSchema,
  countMarkerPassages,
  hasUnpairedAccentMark,
  isSharepicSceneRef,
  isSharepicUploadId,
  isSharepicVorlageRef,
  accentLines,
  focusOfBackground,
  SHAREPIC_MARKER_PASSAGES,
  stripHandMarks,
  stripInlineMarks,
  tightenAccentMarksDeep,
} from '@gruenerator/contracts';

import { createLogger } from '../../utils/logger.js';
import { GEMMA_31B_ON_MELIOUS } from '../ai/gemmaHosts.js';
import { aiObject } from '../ai/generate.js';

import { repairPatchNumbers } from './numberStringRepair.js';
import { paletteHint, paletteSubstitutions, withPaletteColors } from './paletteColors.js';
import { withoutPhotoFocus } from './photoFocus.js';
import { basicsText } from './styleguide.js';
import { toJpegBase64 } from './toJpegBase64.js';
import { structureOf } from './toolSchema.js';

import type { StructuredValidation } from '../ai/structuredParsing.js';

const log = createLogger('sharepicCreator:review');

const PINNED = { provider: GEMMA_31B_ON_MELIOUS.provider, model: GEMMA_31B_ON_MELIOUS.model };

const REVIEW_SYSTEM = `Du bist Art Director für Sharepics (meist Hochformat 4:5; auch 3:4, 1:1 oder 9:16). Du siehst das gerenderte Bild und den Entwurf, aus dem es gebaut ist. Ein Karussell siehst du als Kontaktbogen: die Slides nebeneinander in Wischreihenfolge, oben links jeweils ihre Nummer. Slides und ihre Textelemente (items) sind nummeriert, beides ab 0.

Prüfe in dieser Reihenfolge:
1. Fehler: Überlappt Text mit Text, Kreis oder Logo? Ist Text abgeschnitten oder läuft aus dem Bild? Ist jeder Text gut lesbar (Kontrast)? Stimmen Rechtschreibung und Grammatik?
2. Wirkung (so wie gute Partei-Posts): Ist die Botschaft in zwei Sekunden klar? Ist die Headline groß und kurz genug – sonst kürzen? Gibt es höchstens einen bis zwei Akzente pro Slide? Bilden die Texte einen kompakten Block? Ist zu viel Text drauf? Passt das Foto zum Thema, und liegt der Text auf einer ruhigen Stelle?
3. Nur bei Karussells: Sehen die Slides wie aus einem Guss aus (Hintergrund, Ausrichtung)? Ist die erste Slide ein starker Hook, die letzte ein klarer Schluss? Farbe ändert sich im Karussell nur für alle Slides gemeinsam: use_color für jede Foto-Slide in derselben Farbe wie die übrigen Farbflächen, set_color für jede Slide – nie einzelne Slides umfärben. Eine Fotogeschichte (Fotos über die ganze Slide) behält ihre Fotos: dort kein use_color.

Ist alles gut: ok = true, issues und patch leer. Sonst issues = höchstens 3 kurze deutsche Sätze für die Person, die das Sharepic erstellt (nenne eine Slide darin immer als „Slide N“ mit derselben Zahl wie im patch, ab 0 gezählt – nie „Folie“; das Programm übersetzt das für die Person), und patch = die kleinsten Änderungen, die das beheben. Jede Änderung nennt mit "slide":N die Slide (ohne Angabe: Slide 0):
- {"op":"set_text","item":N,"text":…} – Text kürzen oder korrigieren, nie bei Zitat und Frage (bei liste die Punkte mit \\n trennen)
- {"op":"set_headline","lines":[…],"akzent"?:N,"item"?:N} – Headline neu umbrechen oder kürzen; jede Zeile 1–3 Wörter, 2–4 Zeilen, je Zeile ein Eintrag (kein \\n in einer Zeile). Hervorhebungen (==…==, ++…++) zählen nicht zur Länge und bleiben stehen. Zeilen, die der Auftrag wörtlich vorgibt, bleiben, wie sie sind. Mit "item" wird dieses Element zur Headline (nur auf einer Slide ohne Headline).
- {"op":"remove_item","item":N} – zu viel Text weglassen
- {"op":"set_position","position":"oben"|"mitte"|"unten"}
- {"op":"set_align","align":"links"|"zentriert"}
- {"op":"set_text_side","textSeite":"unten"|"oben"|"links"|"rechts"} – Text auf eine ruhigere Bildseite
- {"op":"set_color","color":…} – Hintergrund- bzw. Flächenfarbe
- {"op":"remove_extra","extra":"stoerer"|"datum"|"ort"|"logo"|"quelle"}
- {"op":"use_color","color":…} – das Foto passt nicht erkennbar zum Thema (Motiv und Auftrag haben nichts miteinander zu tun): stattdessen Markenfarbe – im Zweifel lieber Farbe als ein beliebiges Foto
Eigene Fotos (filename "upload:N") hat die Person selbst mitgebracht, Fotos einer Vorlage ("vorlage:…") gehören zu ihr: nie durch eine Farbe ersetzen (kein use_color) – auch dann nicht, wenn das Motiv nicht zum Thema passt.
Diese Elemente SIND Corporate Design und kein Fehler: der Datumskreis (Deutschland Tanne oder grasgrün, Österreich magenta), der Störer-Kreis (Deutschland grasgrün mit dunkler Schrift, auf grasgrüner Fläche Tanne; Österreich magenta), der Lime-Marker hinter einer Headline-Zeile und lime Einzelwörter (Deutschland), weiße und grüne Zeilenboxen (Deutschland), gelbe kursive Wörter oder Zeilen (Österreich), der Farbverlauf über dem Foto, die Farbfläche, die ins Foto ausblendet, das einfarbig grün eingefärbte Foto über oder unter der Farbfläche (Österreich), der Weiter-Pfeil unten rechts (in einem Karussell, darf auch fehlen) mit einem kurzen Teaser daneben, die Seitenzahl oben („2/5“ oder eine Punktreihe), die kleine Quellenzeile, das dunkle Schild „KI-Generiert …“ unten links auf jeder Slide (Pflichtkennzeichnung, nie entfernen oder bemängeln).
Im Design der GRÜNEN JUGEND (Deutschland) ebenso: schwarze Schrift auf Hellgrün, Lavendel, Pink und Apricot, weiße und hellgrüne Zeilenbalken ohne Abstand und ohne Rundung (die erste Zeile weiß), der schwarze Zackenstern als Störer, die schräge Wortmarke „GRÜNE JUGEND“ unten links. Grüne Jugend Österreich: Headlines in Versalien, Waldgrün mit cremefarbener Schrift, gelbe Wörter, die gelbe gedrehte Ellipse als Störer, weiße Karten mit schwarzem Rand und hartem Schatten, kein Logo.
In Karussells sind Slides ohne Headline gewollt: Geschichte, Kontext und Kritik stehen dort als Absätze (absatz), oft in Zeilenboxen. Mach daraus keine Headline – kürze höchstens den Text.
Eine Headline mit "groesse":"gross" ist auf Wunsch der Person größer gesetzt: nicht als zu groß bemängeln; ein set_headline darauf behält die Größe.
Die handgezeichneten Markierungen im Text – ((Wort)) als Kreis, __Wort__ als Unterstreichung – und die Akzente (==Wort==, ++Passage++) sind gewolltes Design, kein Fehler: der Kreis überdeckt den Text nicht und macht ihn nicht unleserlich. Bemängle sie nicht, und ein set_text oder set_headline darf sie weder entfernen noch hinzufügen; ändere Zeichensetzung nur, wenn sie offensichtlich falsch ist.
Ein Zitat (zitat) bleibt ein Zitat mit seinem Namen: mach es nie zur Headline und lass es nie weg.
Eine Liste (liste) steht in Deutschland auf einer weißen Karte mit dunkler Schrift, ebenso jedes Diagramm: ihr Kontrast hängt nicht von der Folienfarbe ab – bemängle ihn nicht über den Hintergrund und setz dafür keine Farbe.
Ein Diagramm (diagramm) auf der weißen Karte ist gewollt: kein set_text darauf, nicht weglassen; seine Werte stammen aus dem Auftrag.
Eine Infografik (infografik) ist gewollt: die kleinen gezeichneten Illustrationen (oder Icons in Kreisen), die Nummernkreise mit Linie und die Größenunterschiede bei Mengen gehören dazu. Kein set_text darauf, nicht weglassen; melde nur, wenn eine Illustration Text enthält oder offensichtlich nicht zu ihrem Titel passt.
Der Schluss-Aufruf (aufruf) auf der letzten Slide ist gewollt, in Deutschland wie in Österreich – das riesige „!“, der Satz mittig über dem Logo oder die Pille mit dem Hinweis gehören dazu. Er ist kein button – auch die Pille unter einem deutschen petition-Aufruf ist gewollt: nie weglassen, nie zur Headline machen, keine Headline dazusetzen; set_text nur zum Kürzen.
Schlagzeilen-Karte (schlagzeile, gerade oder leicht gedreht wie ein Zeitungsausriss), Bingo-Raster (bingo) und ein Zitat der Gegenseite auf blassem Feld mit ✗ (zitat mit seite gegner) sind gewollt: kein set_text darauf, nicht weglassen; der Wortlaut stammt aus dem Auftrag.
Große Zahl (zahl), Rechnung (rechnung) und Termine (termine) sind gewollt, auch die große Ziffer oder blasse Hintergrundziffer eines nummerierten Punkts und die Ziffern, Pfeile oder Häkchen vor Listenpunkten: kein set_text darauf, nicht zur Headline machen; ihre Zahlen und Daten stammen aus dem Auftrag.
Icon-Liste (iconliste) und Vergleich (vergleich) sind gewollt, die Icons und ✓/✗ gehören dazu: eine iconliste kürzt set_text nur mit genau einer Zeile je Punkt (\\n getrennt), die Icons bleiben; ein vergleich bekommt kein set_text und wird keine Headline.
Ein Steckbrief (steckbrief) ist gewollt: der kleine Gruß, der große Name mit winkender Hand, die verstreuten Merkmale mit handgezeichneten Pfeilen zur Person und die kleine Sonnenblume gehören dazu. Kein set_text darauf, nie weglassen, keine Headline dazusetzen; Name und Merkmale stammen aus dem Auftrag.
Hervorhebung in Texten wie im Entwurf: ==Wort== für den Akzent – kein **fett** einführen, wo der Entwurf ==…== nutzt.
Erfinde keine neuen Inhalte. Ändere nichts, was gut ist. Melde nur, was man sieht. Schlage nichts vor, was du schon einmal vorgeschlagen hast.`;

const REVIEW_SCHEMA = {
  type: 'object',
  properties: {
    ok: { type: 'boolean' },
    issues: { type: 'array', items: { type: 'string' } },
    patch: { type: 'array', items: structureOf(sharepicPatchOpSchema) },
  },
  required: ['ok', 'issues', 'patch'],
};

/**
 * Gemma writes a headline's lines as `text` now and then — same meaning, other key.
 * Accent marks are tightened here too, so a patch cannot reintroduce a raw `==`.
 */
function normalizePatch(input: unknown): unknown {
  if (!input || typeof input !== 'object' || !Array.isArray((input as { patch?: unknown }).patch)) {
    return input;
  }
  const patch = (input as { patch: Record<string, unknown>[] }).patch.map((raw) => {
    const op = tightenAccentMarksDeep(raw);
    if (op?.op !== 'set_headline' || op.lines !== undefined || !Array.isArray(op.text)) return op;
    const { text, ...rest } = op;
    return { ...rest, lines: text };
  });
  return { ...input, patch };
}

type PatchOp = SharepicReviewResponse['patch'][number];

/**
 * The review may fix a typo; it must not rewrite accepted wording. Live
 * (08.12.2026) it turned "((Jede Stunde)) ein Bus, auch am Abend." into
 * "Jede Stunde ein Bus, auch am Abend.-" and "Mehr Busse" into "Mehr ==Busse==":
 * it read the hand-drawn circle as a defect. A text op is dropped when it adds
 * or removes a hand mark or accent (or changes a headline's line accent
 * on unchanged lines), or (set_text only: a headline may gain a
 * closing "!" from the review) when it differs from the old text only by
 * punctuation at its edges (whitespace and line breaks are layout, they pass).
 */
const MARK_TOKENS = /\(\(|\)\)|__|==|\+\+/g;
const marksOf = (text: string) => (text.match(MARK_TOKENS) ?? []).join('');
const plainOf = (text: string) =>
  stripInlineMarks(stripHandMarks(text)).replace(/\s+/g, ' ').trim();
/** Plain text without the punctuation and spaces at its edges: what a stray "-" is made of. */
const coreOf = (text: string) => plainOf(text).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');

/** The wording an item carries, as the applier's `withText` addresses it; null: no text op reaches it. */
function wordingOf(item: SharepicItem | undefined): string | null {
  if (!item) return null;
  if (item.type === 'headline') return item.lines.join(' ');
  if (item.type === 'liste') return item.items.join('\n');
  if (item.type === 'iconliste') return item.zeilen.map((z) => z.text).join('\n');
  return 'text' in item && typeof item.text === 'string' ? item.text : null;
}

function rewritesAcceptedWording(op: PatchOp, slides: SharepicSlide[]): boolean {
  if (op.op !== 'set_text' && op.op !== 'set_headline') return false;
  const items = slides[op.slide ?? 0]?.items ?? [];
  const target =
    op.item !== undefined
      ? items[op.item]
      : op.op === 'set_headline'
        ? items.find((i) => i.type === 'headline')
        : undefined;
  const before = wordingOf(target);
  if (before === null) return false;
  const after = op.op === 'set_text' ? op.text : op.lines.join(' ');
  // An absent akzent clears the accent (the applier builds the headline anew), so it counts as none.
  const accentChanged =
    op.op === 'set_headline' &&
    target?.type === 'headline' &&
    target.lines.length === op.lines.length &&
    target.lines.every((line, k) => plainOf(line) === plainOf(op.lines[k]!)) &&
    accentLines(target.akzent).join() !== accentLines(op.akzent).join();
  const dropped =
    marksOf(before) !== marksOf(after) ||
    accentChanged ||
    (op.op === 'set_text' &&
      plainOf(before) !== plainOf(after) &&
      coreOf(before) === coreOf(after));
  if (dropped) log.info(`review op dropped, it rewrites accepted wording: ${JSON.stringify(op)}`);
  return dropped;
}

/**
 * On a measured photo the program has placed the text by the faces, which the
 * review only guesses from the picture. Live (22.12.2026) it answered a chin
 * close to the text with a side column, and the scrim then lay over the face.
 */
function movesMeasuredText(op: PatchOp, slides: SharepicSlide[]): boolean {
  if (op.op !== 'set_text_side' && op.op !== 'set_position') return false;
  const bg = slides[op.slide ?? 0]?.background;
  if (bg?.kind !== 'foto' || !focusOfBackground(bg)) return false;
  const column =
    op.op === 'set_text_side' && (op.textSeite === 'links' || op.textSeite === 'rechts');
  return column || !!focusOfBackground(bg)?.gesicht;
}

/**
 * A removal of an item the same patch rewrites contradicts it: removals run
 * last, so the new text would go with the item. Live (21.10.2026) the review
 * took the place line under the text for the invitation, rewrote the
 * invitation and removed it. The item stays.
 */
function removesRewritten(op: PatchOp, patch: readonly PatchOp[]): boolean {
  return (
    op.op === 'remove_item' &&
    patch.some(
      (other) =>
        (other.op === 'set_text' || other.op === 'set_headline') &&
        other.item === op.item &&
        (other.slide ?? 0) === (op.slide ?? 0)
    )
  );
}

/**
 * A quote that becomes a headline loses its speaker; one that is removed loses
 * the point of the slide; rewording a quote or question falsifies what was
 * said; a chart or comparison has no text to reword; a steckbrief slide is
 * laid out as a whole. All are dropped, silently, like any other bad op. `removed` collects
 * the quotes earlier ops of the same patch already take away, so two removals
 * cannot together leave none.
 */
function protectsZitat(
  op: SharepicReviewResponse['patch'][number],
  slides: SharepicSlide[],
  removed: Set<string>
): boolean {
  // A steckbrief fills its slide: its texts, its person and the photo layout stay.
  if (
    (op.op === 'set_text' ||
      op.op === 'set_headline' ||
      op.op === 'remove_item' ||
      op.op === 'use_color' ||
      op.op === 'set_text_side') &&
    slides[op.slide ?? 0]?.items.some((i) => i.type === 'steckbrief')
  ) {
    return true;
  }
  if (op.op !== 'set_text' && op.op !== 'set_headline' && op.op !== 'remove_item') return false;
  // The closing call carries its slide alone: no headline joins it.
  if (op.op === 'set_headline' && slides[op.slide ?? 0]?.items.some((i) => i.type === 'aufruf')) {
    return true;
  }
  if (op.item === undefined) return false;
  const target = slides[op.slide ?? 0]?.items[op.item];
  // A chart's values come from the request, a comparison has no single text:
  // no op turns either into text.
  if (
    target?.type === 'diagramm' ||
    target?.type === 'vergleich' ||
    target?.type === 'zahl' ||
    target?.type === 'rechnung' ||
    target?.type === 'termine' ||
    target?.type === 'schlagzeile' ||
    target?.type === 'bingo'
  ) {
    return op.op !== 'remove_item';
  }
  // The closing call stays one: shortened, never dropped or turned into a headline.
  if (target?.type === 'aufruf') return op.op !== 'set_text';
  if (op.op === 'set_text') return target?.type === 'zitat' || target?.type === 'frage';
  if (target?.type !== 'zitat') return false;
  if (op.op === 'set_headline') return true;
  const zitate = slides.flatMap((s, i) =>
    s.items.flatMap((item, j) => (item.type === 'zitat' ? [`${i}:${j}`] : []))
  );
  if (zitate.filter((key) => !removed.has(key)).length <= 1) return true;
  removed.add(`${op.slide ?? 0}:${op.item}`);
  return false;
}

/**
 * A carousel holds one look (see carouselLook.ts). Live the review swapped three
 * of six story photos for mint, hellgrau and grasgrün, one slide at a time. A
 * colour op stands only when it recolours the whole carousel in one colour:
 * use_color on every stock photo (matching the colour slides already there),
 * set_color on every slide. Otherwise those ops go, silently. A photo story
 * (full-bleed photos) keeps its photos: live the review turned all six into
 * mint, and the story's zeilenboxen stood on a plain colour (#4616).
 */
function keepsCarouselLook(
  patch: SharepicReviewResponse['patch'],
  slides: SharepicSlide[]
): SharepicReviewResponse['patch'] {
  if (slides.length < 3) return patch;
  const all = slides.map((_, i) => i);
  const story = slides.slice(1).some((s) => s.background.kind === 'foto');
  const photos = all.filter((i) => {
    const bg = slides[i]!.background;
    return (
      bg.kind !== 'farbe' &&
      !isSharepicUploadId(bg.filename) &&
      !isSharepicSceneRef(bg.filename) &&
      !isSharepicVorlageRef(bg.filename)
    );
  });
  const plain = new Set(
    slides.flatMap((s) => (s.background.kind === 'farbe' ? [s.background.color] : []))
  );
  const whole = (kind: 'use_color' | 'set_color', targets: number[]) => {
    const ops = patch.flatMap((op) => (op.op === kind ? [op] : []));
    const colors = new Set(ops.map((op) => op.color));
    if (!ops.length) return true;
    if (colors.size !== 1) return false;
    if (kind === 'use_color' && plain.size && !plain.has(ops[0]!.color)) return false;
    return targets.every((i) => ops.some((op) => (op.slide ?? 0) === i));
  };
  const keepUse = !story && whole('use_color', photos);
  const keepSet = whole('set_color', all);
  return patch.filter(
    (op) => (op.op !== 'use_color' || keepUse) && (op.op !== 'set_color' || keepSet)
  );
}

/** `slides` (the draft the review looked at) lets the review protect its quotes. */
export function validateReview(
  input: unknown,
  itemCounts: number[],
  slides: SharepicSlide[] = []
): StructuredValidation<SharepicReviewResponse> {
  const parsed = sharepicReviewResponseSchema.safeParse(normalizePatch(input));
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues
        .map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`)
        .join('; '),
    };
  }
  for (const op of parsed.data.patch) {
    const texts = op.op === 'set_text' ? [op.text] : op.op === 'set_headline' ? op.lines : [];
    // Live Gemma closed its JSON inside a line („==Hitzefallen.==],slide:0}]") and the next round repeated it.
    // „[…]" is how a shortened quote is marked, not JSON.
    if (texts.some((t) => /[{}[\]]/.test(t.replace(/\[(?:…|\.\.\.)\]/g, '')))) {
      return {
        ok: false,
        error: 'Im Text stehen Klammern aus dem JSON – jede Zeile ist nur der sichtbare Text.',
      };
    }
    if (texts.some(hasUnpairedAccentMark)) {
      return {
        ok: false,
        error:
          'Ein einzelnes == oder ++ im Text – Hervorhebungen immer als ==Wort== bzw. ++Passage++ paaren, ohne Leerzeichen innen.',
      };
    }
    // Same marker rules as a draft: at most two passages, and only where a
    // marker may stand (quote, paragraph, headline, call). Austria is checked by the composer.
    const passages = texts.reduce((n, t) => n + countMarkerPassages(t), 0);
    const target = op.op === 'set_text' ? slides[op.slide ?? 0]?.items[op.item ?? -1] : null;
    if (
      passages > SHAREPIC_MARKER_PASSAGES ||
      (passages > 0 &&
        target &&
        target.type !== 'zitat' &&
        target.type !== 'absatz' &&
        target.type !== 'headline' &&
        target.type !== 'aufruf')
    ) {
      return {
        ok: false,
        error: `++Passage++ steht nur in zitat, absatz, headline und aufruf, höchstens ${SHAREPIC_MARKER_PASSAGES} pro Slide.`,
      };
    }
    const slide = op.slide ?? 0;
    const count = itemCounts[slide];
    if (count === undefined) {
      return { ok: false, error: `Es gibt nur die Slides 0 bis ${itemCounts.length - 1}.` };
    }
    if ('item' in op && op.item !== undefined && op.item >= count) {
      return { ok: false, error: `Slide ${slide} hat nur die items 0 bis ${count - 1}.` };
    }
  }
  const removed = new Set<string>();
  // Only a rewrite that survives the protections can contradict a removal.
  const kept = parsed.data.patch.filter(
    (op) =>
      !protectsZitat(op, slides, removed) &&
      !rewritesAcceptedWording(op, slides) &&
      !movesMeasuredText(op, slides)
  );
  const patch = keepsCarouselLook(
    kept.filter((op) => !removesRewritten(op, kept)),
    slides
  );
  return { ok: true, value: { ...parsed.data, issues: parsed.data.issues.slice(0, 3), patch } };
}

/** Live the review shrank a headline right after "Schrift größer" and rewrote one on a colour edit. */
const EDIT_RULE =
  'Das Sharepic wurde gerade auf diesen Änderungswunsch hin überarbeitet. Die Änderung ist gewollt: mach sie nie rückgängig und widersprich ihr nicht – weder in issues noch im patch (nach „Schrift größer“ keine Headline als zu groß bemängeln oder kürzen, nach einer Farbänderung die Farbe nicht zurücksetzen). Prüfe vor allem, ob dabei etwas kaputtgegangen ist (Überlappung, Abgeschnittenes, Kontrast), und schreib keine Texte um, die der Wunsch nicht betrifft.';

const SLIDE_WITH_FOLIE = /\b(Slides?\s+\d+)\s*\(Folien?\s+\d+\)/g;
const FOLIE_WITH_SLIDE = /\bFolien?\s+\d+\s*\((Slides?\s+\d+)\)/g;

/** A „Folie N“ the model numbered itself, without the 0-based „Slide N“ beside it. */
const ownFolie = (issue: string) =>
  /\bFolien?\s+\d+/.test(issue.replace(SLIDE_WITH_FOLIE, '$1').replace(FOLIE_WITH_SLIDE, '$1'));

/**
 * Issues reach the person: the model's 0-based "Slide N" becomes "Folie N+1".
 * A label the model already added beside it ("Slide 1 (Folie 2)") goes.
 */
const folien = (issue: string) =>
  issue
    .replace(FOLIE_WITH_SLIDE, '$1')
    .replace(SLIDE_WITH_FOLIE, '$1')
    .replace(/\bSlides?\s+(\d+)\b/g, (_, n: string) => `Folie ${Number(n) + 1}`);

const flat = (text: string) => stripInlineMarks(text).toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * Slides whose headline the request spells out line by line. Live the review
 * re-wrapped „Mehr ==Radwege== für eine“ / „Stadt für alle“ twice and lost the
 * break and the accent the brief asked for.
 */
function dictatedHeadlineSlides(spec: SharepicSpec, prompt: string): Set<number> {
  // Quoted only: a headline built from the brief's prose stays the review's to re-wrap.
  const quoted = [...prompt.matchAll(/[„“"»«‚‘']([^„“”"»«‚‘’']+)[“”"«»‘’']/g)].map((m) =>
    flat(m[1]!)
  );
  const out = new Set<number>();
  spec.slides.forEach((slide, s) => {
    const headline = slide.items.find((item) => item.type === 'headline');
    if (headline?.lines.every((line) => quoted.some((q) => q.includes(flat(line))))) out.add(s);
  });
  return out;
}

const HEADLINE_HINT = /headline|überschrift|zeile/i;

/** The 0-based slide an issue names; a single-slide issue names none. */
const slideOf = (issue: string) => Number(/\bSlides?\s+(\d+)/.exec(issue)?.[1] ?? 0);

/** A failed check is not a failed draft: the draft stands, unreviewed. */
export async function reviewSharepic(
  spec: SharepicSpec,
  prompt: string,
  image: string,
  mode: SharepicReviewMode = 'draft'
): Promise<SharepicReviewResponse> {
  const slides = withoutPhotoFocus(spec)
    .slides.map((slide, s) => {
      const { items, ...frame } = slide;
      const lines = items.map((item, i) => `  ${i}: ${JSON.stringify(item)}`).join('\n');
      return `Slide ${s}: ${JSON.stringify(frame)}\n items:\n${lines}`;
    })
    .join('\n\n');
  // The draft already took the closest colour; a patch back to "sand" only retried.
  const palette = paletteSubstitutions(prompt, spec.locale, spec.brand);
  const colourHint = palette.length ? `\n\n${paletteHint(palette)}` : '';
  try {
    const result = await aiObject<SharepicReviewResponse>({
      lane: 'sharepic_creator_review',
      pinned: PINNED,
      system: `${REVIEW_SYSTEM}\n\n${basicsText(spec.locale, spec.brand)}`,
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'image',
              source: {
                data: await toJpegBase64(image, { width: 2048, height: 1024 }),
                media_type: 'image/jpeg',
              },
            },
            {
              type: 'text',
              text: `${mode === 'edit' ? `Änderungswunsch der Person:\n${prompt}\n\n${EDIT_RULE}` : `Auftrag:\n${prompt}`}${colourHint}\n\nEntwurf (${spec.slides.length === 1 ? 'Einzelbild' : `Karussell, ${spec.slides.length} Slides`}):\n${slides}`,
            },
          ],
        },
      ],
      toolName: 'pruefung_abgeben',
      toolDescription: 'Gib das Prüfergebnis mit Problemen und Korrekturen ab.',
      schema: REVIEW_SCHEMA,
      validate: (rawInput, attempt, attempts) => {
        const numbersFixed = repairPatchNumbers(rawInput);
        if (numbersFixed.repairs.length)
          log.info(`read quoted numbers: ${numbersFixed.repairs.join(', ')}`);
        const checked = validateReview(
          withPaletteColors(numbersFixed.input, spec.locale, spec.brand),
          spec.slides.map((slide) => slide.items.length),
          spec.slides
        );
        if (!checked.ok) return checked;
        const dictated = dictatedHeadlineSlides(spec, prompt);
        if (dictated.size) {
          checked.value.patch = checked.value.patch.filter(
            (op) => op.op !== 'set_headline' || !dictated.has(op.slide ?? 0)
          );
          checked.value.issues = checked.value.issues.filter(
            (issue) => !(HEADLINE_HINT.test(issue) && dictated.has(slideOf(issue)))
          );
        }
        // Live "Folie 1" meant 0-based slide 1: its own count cannot be read back.
        const counted = checked.value.issues.filter(ownFolie);
        if (!counted.length) return checked;
        if (attempt < attempts) {
          return {
            ok: false,
            error: `Nenne Slides in issues als „Slide N“ (0-basiert wie im patch), nicht als „Folie“: ${counted.join(' | ')}`,
          };
        }
        const issues = checked.value.issues.filter((issue) => !ownFolie(issue));
        return { ok: true, value: { ...checked.value, issues } };
      },
      maxOutputTokens: 8000,
      label: 'sharepicCreator:review',
    });
    if (result.ok) {
      log.info(
        `review ok=${result.data.ok} issues=${JSON.stringify(result.data.issues)} patch=${JSON.stringify(result.data.patch)}`
      );
      return { ...result.data, issues: result.data.issues.map(folien) };
    }
    log.warn(`review rejected: ${result.error}`);
  } catch (err) {
    log.warn(`review failed: ${err instanceof Error ? err.message : String(err)}`);
  }
  return {
    ok: true,
    issues: ['Die automatische Prüfung war nicht erreichbar — bitte selbst ansehen.'],
    patch: [],
  };
}
