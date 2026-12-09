/**
 * The Grünerator's own host services: the Vorlagen behind the „Vorlagen" tab,
 * the blocks of the Elemente panel and the print Vorlagen composer. Only the
 * Grünerator UI reads them (`VorlagenSection`, `blockInsert`), so the editor
 * core does not declare them; this file adds them to `CanvasEditorServices`
 * and `CanvasPrintService` by interface augmentation.
 *
 * Every module that reads or supplies these members imports from here, and so
 * does the package barrel, so the augmentation is in every program that sees
 * them.
 */
import type { SharepicTweak, SharepicTweakChoice } from './composer/sharepicTweaks';
import type { ReplaceDeckOps } from '@ggraphic/editor/collab';
import type { BlockSlide, LiftedBlock } from '@ggraphic/editor/elements';
import type { CanvasPrintService } from '@ggraphic/editor/services';
import type {
  CanvasVorlage,
  FolienVorlage,
  PrintSpec,
  PrintVorlage,
  SharepicBlock,
  SharepicBrand,
  SharepicColor,
  SharepicCreatorLocale,
  SharepicFormat,
  SharepicSeite,
  VorlageNutzungArt,
} from '@gruenerator/contracts';

/** The print service with the Grünerator's members (`composePrint`) on it. */
export type { CanvasPrintService };

/** A page a Vorlage composes to, ready for `replaceDeck`. */
export interface VorlagePage {
  configId: string;
  state: Record<string, unknown>;
}

/** One of the viewer's own designs in the tab's „Meine": a Vorlage they saved, or a design they made. */
export interface EigeneVorlage {
  id: string;
  kind: 'vorlage' | 'design';
  titel: string;
  /** The canvas format id; the tab shows only the document's. */
  format: string;
  /** Preview image; null leaves a plain tile with the title. */
  thumb: string | null;
  /** ISO time of the last change. */
  updatedAt: string;
  /** The design's pages, loaded when it is picked. */
  compose: () => Promise<VorlagePage[]>;
}

/**
 * The host's pages behind the „Vorlagen" tab of a sharepic, each Vorlage
 * slide among them. `composeSeite` turns one into a page (needs the browser:
 * fonts, photo tones) and keeps its spec on it, so the chat can go on editing it.
 */
export interface CanvasVorlagenService {
  /** The Seiten in one design; the tab asks for the one the sharepic is in. */
  listSeiten: (brand: SharepicBrand) => Promise<SharepicSeite[]>;
  composeSeite: (seite: SharepicSeite, format: SharepicFormat) => Promise<VorlagePage[]>;
  /**
   * „Mit KI hinzufügen" in the page picker: of `candidates` (the Seiten most
   * like the design, best first) the host's AI picks the one that continues
   * `deck` (the design's text) and writes its text. Without it the picker
   * offers no AI page.
   */
  draftNextSeite?: (input: {
    candidates: readonly SharepicSeite[];
    deck: string;
    format: SharepicFormat;
    brand: SharepicBrand;
  }) => Promise<{ seite: SharepicSeite; pages: VorlagePage[] }>;
  /**
   * „Vorlage ändern" that keeps the page's text: the Seite with `text` written
   * into it by the host's AI. Without it the picker restyles only pages
   * without text.
   */
  fillSeite?: (
    seite: SharepicSeite,
    format: SharepicFormat,
    text: string
  ) => Promise<VorlagePage[]>;
  /** Vorlagen saved as finished pages, for every format; the tab shows the document's. */
  listCanvas?: () => Promise<CanvasVorlage[]>;
  /**
   * The viewer's own saved Vorlagen and recent designs, for every format; the
   * tab's „Meine" shows the document's. Without it the tab has no „Meine".
   */
  listMine?: () => Promise<EigeneVorlage[]>;
  /** The slide deck Vorlagen (Stile) of the viewer's country, for „Vorlage für alle Folien". */
  loadDeckVorlagen?: () => Promise<FolienVorlage[]>;
  /** The print Vorlagen of the viewer's country; their specs compose through `print.composePrint`. */
  listPrint?: () => Promise<PrintVorlage[]>;
  /**
   * Copies a print Vorlage into a new design of the viewer's own and opens it;
   * without this the tab only replaces the design.
   */
  openPrintAsNew?: (vorlage: PrintVorlage) => void;
  /**
   * One Vorlage was applied in the editor, for the host's anonymous use count.
   * Called for what the editor composes itself (a whole Vorlage, a template
   * slide, a deck style); Seiten and blocks go through the host's own compose
   * calls above, so the host counts those there.
   */
  recordUse?: (art: VorlageNutzungArt, id: string) => void;
  /** The host's blocks for the viewer, for the Elemente panel. */
  listBloecke?: (brand: SharepicBrand) => Promise<SharepicBlock[]>;
  /** Composes a block on `color` in `format` (needs the browser: fonts); the slide holds it alone. */
  composeBlock?: (
    block: SharepicBlock,
    options: { format: SharepicFormat; color: SharepicColor }
  ) => Promise<BlockSlide>;
}

/**
 * Turns a block the host composed (`CanvasVorlagenService.composeBlock`) into
 * items for a page. The editor places the result (`placeBlock`) and selects
 * its parts.
 *
 * Without it the editor offers no blocks: no „Blöcke" category in the
 * Elemente panel and no block drop onto a page, as without a block catalogue.
 */
export interface CanvasBlockService {
  /** The colour to compose a block on for a page with this background. */
  ground: (
    locale: SharepicCreatorLocale,
    page: { backgroundMode?: unknown; backgroundColor?: unknown },
    fallback: SharepicColor,
    brand?: SharepicBrand
  ) => SharepicColor;
  /** The elements of `items` cut loose from the composed slide, ids made unique by `token`. */
  lift: (slide: BlockSlide, items: readonly number[], token: string) => LiftedBlock;
}

/** A page as the „Design" tab hands it to the host. */
export interface DesignPage {
  id: string;
  configId: string;
  state: Record<string, unknown>;
}

/**
 * The „Design" tab: the looks a sharepic or carousel from the creator can
 * switch between without the model (navigation, page number, numbering,
 * colour …), the options the Studio offered on a finished draft. A choice is
 * a deck choice: every page of the deck is composed afresh in it, with the
 * person's hand edits put back where they still fit (needs the browser:
 * fonts, photo tones). Without this service the tab is hidden.
 */
export interface CanvasDesignService {
  /** The options of `deck` as its pages stand; empty when nothing varies. */
  options: (pages: readonly DesignPage[], deck: string) => Promise<SharepicTweak[]>;
  /**
   * The deck in `choice`, from the live pages (`getPages` is read again when
   * a hand edit landed while composing); null when the deck is gone.
   * `dropped` counts the hand edits the new look could not keep.
   */
  apply: (
    getPages: () => readonly DesignPage[],
    deck: string,
    choice: SharepicTweakChoice
  ) => Promise<{ ops: ReplaceDeckOps; dropped: number } | null>;
  /**
   * „Größe ändern": the deck composed in `format` and opened as a copy; the
   * open design stays as it is (its format belongs to the document, not to
   * the undo history). False when the deck is gone. When omitted, the tab
   * offers no sizes.
   */
  resize?: (
    getPages: () => readonly DesignPage[],
    deck: string,
    format: SharepicFormat
  ) => Promise<boolean>;
}

declare module '@ggraphic/editor/host' {
  interface CanvasEditorHostServices {
    /** The host's Vorlagen for the „Vorlagen" tab; when omitted, the tab is hidden. */
    vorlagen?: CanvasVorlagenService;

    /**
     * Turns composed blocks into page items (`CanvasBlockService`). When
     * omitted, the editor offers no blocks, even with `vorlagen.listBloecke`
     * and `vorlagen.composeBlock`.
     */
    blocks?: CanvasBlockService;

    /** The creator looks behind the „Design" tab; when omitted, the tab is hidden. */
    design?: CanvasDesignService;
  }
}

declare module '@ggraphic/editor/services' {
  interface CanvasPrintService {
    /**
     * The pages of a print Vorlage's spec (measures text: fonts must be ready).
     * Without a print service the „Vorlagen" tab lists no print Vorlagen.
     */
    composePrint: (spec: PrintSpec) => {
      templateType: string;
      slides: readonly Record<string, unknown>[];
    };
  }
}
