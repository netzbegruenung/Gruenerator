import './canvasHost';
import { formatLabel, getCanvasFormat } from '@ggraphic/editor/templates';
import { CanvasEditorProvider } from '@gruenerator/canvas-editor';
import { sharepicBlockSpec, sharepicFormatSchema, sharepicSeiteSpec } from '@gruenerator/contracts';
import { ApiError, getContractsClient } from '@gruenerator/shared/api';
import { canRequestFeedback, requestFeedback } from '@gruenerator/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useMemo, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';

import { useAuthStore } from '../../stores/authStore';
import { fillSpecWithText } from '../vorlagen/fillSpecWithText';
import { usePrintVorlage } from '../vorlagen/hooks/usePrintVorlage';
import {
  canvasVorlagenQuery,
  folienVorlagenQuery,
  printVorlagenQuery,
  sharepicBloeckeQuery,
  sharepicSeitenQuery,
} from '../vorlagen/hooks/useSharepicVorlagen';
import { recordVorlageNutzung } from '../vorlagen/recordVorlageNutzung';

import { CanvasChatDraftIdContext } from './CanvasChatDocContext';
import { canvasQueryOptions, seedCanvasQuery } from './canvasQuery';
import { fetchEigeneVorlagen } from './eigeneVorlagen';
import { webCanvasEditorServices } from './webCanvasEditorServices';

import type {
  CanvasDesignService,
  CanvasEditorServices,
  DesignPage,
  VorlagePage,
} from '@gruenerator/canvas-editor';
import type { SharepicTweakChoice } from '@gruenerator/canvas-editor/composer';
import type {
  CanvasDocument,
  SharepicBlock,
  SharepicBrand,
  SharepicColor,
  SharepicFormat,
  SharepicPhotoAttribution,
  SharepicSeite,
  SharepicSpec,
} from '@gruenerator/contracts';

/**
 * A spec as pages for the open design — the same composition as the copy at
 * /studio/vorlage/:id, with the spec kept on the pages for the chat. Loaded
 * on the first pick: opening the editor does not need the composer.
 */
async function composeSpec(
  spec: SharepicSpec,
  attributions: (SharepicPhotoAttribution | null)[],
  aiWritten = false
): Promise<VorlagePage[]> {
  const { canvasSeed, composeCreatorSharepic, creatorPhotoSrc } =
    await import('./freitext/composeForRender');
  // A plain copy is hand-made from stock photos; only AI-written text carries the AI label.
  const composed = await composeCreatorSharepic(spec, attributions, creatorPhotoSrc, aiWritten);
  const { pages } = canvasSeed(composed, { base: spec, tweaks: {}, attributions });
  return pages.map(({ configId, state }) => ({ configId, state }));
}

/**
 * A single Seite, composed in the design's format. The editor composes a Seite
 * only to place it, so each compose below — Seite, filled Seite, AI-drafted
 * Seite, block — is one use and counted here.
 */
const composeSeite = (seite: SharepicSeite, format: SharepicFormat) => {
  recordVorlageNutzung('seite', seite.id);
  return composeSpec(sharepicSeiteSpec(seite, format), [seite.attribution]);
};

/** The „Design" tab: the creator looks of a deck (loaded on the first open, like the composer). */
async function recomposeDeck(
  getPages: () => readonly DesignPage[],
  deck: string,
  choice: SharepicTweakChoice,
  format?: SharepicFormat
) {
  const [{ retweakDeck }, { composeCreatorSharepic, creatorPhotoSrc }] = await Promise.all([
    import('./retweakDeck'),
    import('./freitext/composeForRender'),
  ]);
  return retweakDeck(
    getPages,
    deck,
    choice,
    (spec, attributions, { ownPhoto, kiLabel }) =>
      composeCreatorSharepic(
        spec,
        attributions,
        (filename) => ownPhoto(filename) ?? creatorPhotoSrc(filename),
        kiLabel
      ),
    format
  );
}

const design: CanvasDesignService = {
  options: async (pages, deck) => (await import('./retweakDeck')).deckTweaks(pages, deck),
  apply: recomposeDeck,
};

/**
 * „Größe ändern" for the creator's decks: every deck on the pages composed
 * afresh in `formatId` (a sharepic size only), in the look it has now. Pages
 * of no deck keep the editor's generic scaling; null when nothing was
 * composed.
 */
export async function recomposeInSize(
  pages: readonly DesignPage[],
  formatId: string
): Promise<DesignPage[] | null> {
  const size = sharepicFormatSchema.safeParse(formatId);
  if (!size.success) return null;
  const { deckPages, readSharepicSource } = await import('@gruenerator/canvas-editor/composer');
  const decks = new Set(pages.flatMap((p) => readSharepicSource(p)?.deck ?? []));
  const out = new Map<string, DesignPage>();
  for (const deck of decks) {
    const members = deckPages(pages, deck);
    const result = await recomposeDeck(
      () => pages,
      deck,
      members[0]?.source.tweaks ?? {},
      size.data
    );
    for (const update of result?.ops.updates ?? []) {
      const page = pages.find((p) => p.id === update.pageId);
      if (page) out.set(page.id, { ...page, state: update.state });
    }
  }
  return out.size === 0 ? null : pages.map((p) => out.get(p.id) ?? p);
}

/** „Kopieren & Größe ändern": the pages (already laid out for `formatId`) stored as a new canvas. */
export async function createCopyInSize(
  pages: readonly DesignPage[],
  formatId: string,
  title: string
): Promise<CanvasDocument> {
  const seeded = pages.map((p, i) => ({ id: `seed-${i}`, configId: p.configId, state: p.state }));
  const format = getCanvasFormat(formatId);
  const res = await getContractsClient().canvas.create({
    body: {
      title: `${title} (${format ? formatLabel(format) : formatId})`,
      template_type: seeded[0]!.configId,
      initial_state: { ...seeded[0]!.state, pages: seeded },
      format: formatId,
      page_count: seeded.length,
    },
  });
  if (res.status !== 201) {
    throw new ApiError(res.status, `Canvas konnte nicht erstellt werden (HTTP ${res.status}).`);
  }
  return res.body;
}

/** „Mit KI hinzufügen": the server picks one of the candidates and writes it as the next page. */
async function draftNextSeite({
  candidates,
  deck,
  format,
  brand,
}: {
  candidates: readonly SharepicSeite[];
  deck: string;
  format: SharepicFormat;
  brand: SharepicBrand;
}) {
  const res = await getContractsClient().sharepicCreator.nextSeite({
    body: { candidates: candidates.map((s) => s.id), deck, format, brand },
  });
  if (res.status !== 200) {
    throw new ApiError(res.status, `Die Seite ließ sich nicht schreiben (HTTP ${res.status}).`);
  }
  const seite = candidates.find((s) => s.id === res.body.seiteId);
  if (!seite) throw new Error(`the server picked an unknown Seite: ${res.body.seiteId}`);
  recordVorlageNutzung('seite', seite.id);
  return { seite, pages: await composeSpec(res.body.spec, res.body.attributions, true) };
}

/** „Vorlage ändern" with the page's own text written into the Seite. */
async function fillSeite(seite: SharepicSeite, format: SharepicFormat, text: string) {
  const filled = await fillSpecWithText(sharepicSeiteSpec(seite, format), text);
  // No silent fallback to the sample copy: the person asked to keep their text.
  if (!filled) throw new Error('the draft did not fill the Seite');
  recordVorlageNutzung('seite', seite.id);
  return composeSpec(filled.spec, filled.attributions, true);
}

/** A block alone on `color`, composed like a Seite; the editor cuts its elements out. */
async function composeBlock(
  block: SharepicBlock,
  { format, color }: { format: SharepicFormat; color: SharepicColor }
) {
  recordVorlageNutzung('block', block.id);
  const { composeCreatorSharepic, creatorPhotoSrc } = await import('./freitext/composeForRender');
  const spec = sharepicBlockSpec(block.locale, { ...block, color }, format);
  const composed = await composeCreatorSharepic(spec, [null], creatorPhotoSrc, false);
  return composed.slides[0]!;
}

export function WebCanvasEditorProvider({
  children,
  allowStickerCreator = true,
  allowVorlagen = true,
  canvasId = null,
}: {
  children: ReactNode;
  /** The design being edited; the Vorlagen tab's „Meine" leaves it out. */
  canvasId?: string | null;
  /** False where `window.open` goes nowhere, e.g. inside the native app's WebView. */
  allowStickerCreator?: boolean;
  /** False where the design must not be changed: read-only viewers, the app's postMessage editor. */
  allowVorlagen?: boolean;
}) {
  const isAustrianUser = useAuthStore((s) => s.locale === 'de-AT');
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const draftId = useId();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  // The gallery's „Verwenden": compose the print Vorlage into a new canvas and open it.
  const { openPrintVorlage } = usePrintVorlage();
  const services = useMemo<CanvasEditorServices>(() => {
    const { openStickerCreator, ...rest } = webCanvasEditorServices;
    return {
      ...rest,
      ...(allowStickerCreator && openStickerCreator ? { openStickerCreator } : {}),
      ...(allowVorlagen
        ? {
            vorlagen: {
              listSeiten: (brand) => queryClient.fetchQuery(sharepicSeitenQuery(brand)),
              composeSeite,
              draftNextSeite,
              fillSeite,
              listCanvas: () => queryClient.fetchQuery(canvasVorlagenQuery()),
              listMine: () => fetchEigeneVorlagen({ userId, openCanvasId: canvasId }),
              loadDeckVorlagen: () => queryClient.fetchQuery(folienVorlagenQuery()),
              listPrint: () => queryClient.fetchQuery(printVorlagenQuery()),
              openPrintAsNew: (vorlage) => void openPrintVorlage(vorlage),
              listBloecke: (brand) => queryClient.fetchQuery(sharepicBloeckeQuery(brand)),
              composeBlock,
              recordUse: recordVorlageNutzung,
            },
            design,
            ...(canvasId && {
              resize: {
                recompose: recomposeInSize,
                copy: async (formatId, pages) => {
                  if (pages.length === 0) return false;
                  const title =
                    queryClient.getQueryData(canvasQueryOptions(canvasId).queryKey)?.title ??
                    'Design';
                  const copy = await createCopyInSize(pages, formatId, title);
                  seedCanvasQuery(queryClient, copy);
                  void navigate(`/studio/canvas/${copy.id}`);
                  return true;
                },
                persistFormat: async (format) => {
                  const res = await getContractsClient().canvas.update({
                    params: { id: canvasId },
                    body: { format },
                  });
                  if (res.status !== 200) {
                    throw new ApiError(res.status, `Größe nicht gespeichert (HTTP ${res.status}).`);
                  }
                  queryClient.setQueryData(canvasQueryOptions(canvasId).queryKey, (old) =>
                    old ? { ...old, format } : old
                  );
                },
              },
            }),
          }
        : {}),
      feedback: { canRequest: canRequestFeedback, request: requestFeedback },
      userLocale: isAustrianUser ? 'de-AT' : 'de-DE',
    };
  }, [
    isAustrianUser,
    userId,
    canvasId,
    allowStickerCreator,
    allowVorlagen,
    queryClient,
    navigate,
    openPrintVorlage,
  ]);
  return (
    <CanvasEditorProvider services={services}>
      <CanvasChatDraftIdContext.Provider value={draftId}>
        {children}
      </CanvasChatDraftIdContext.Provider>
    </CanvasEditorProvider>
  );
}
