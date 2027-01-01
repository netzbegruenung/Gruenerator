import { toast } from 'sonner';

import { pageCenterBox } from '../geometry';
import { addItem } from '../mutations/items';
import { usePdfUiStore } from '../pdfUiStore';

import type { PdfBox } from '@gruenerator/contracts';

export const REDACT_DEFAULTS = { w: 120, h: 24 } as const;

export const REDACT_NOTICE =
  'Geschwärzte Seiten werden beim Herunterladen zu einem Bild: Der Text darunter ist danach wirklich weg und lässt sich auf dieser Seite nicht mehr markieren oder durchsuchen.';

let noticeShown = false;

/** Shows the rasterising notice once per session (page load). */
export function showRedactNoticeOnce(): void {
  if (noticeShown) return;
  noticeShown = true;
  toast.info(REDACT_NOTICE, { duration: 12000 });
}

/** Test seam: forget that the notice was shown. */
export function resetRedactNotice(): void {
  noticeShown = false;
}

/** Adds one black box (a redact item with a single rect) and selects it. */
export function addRedaction(
  ydoc: Parameters<typeof addItem>[0],
  pageId: string,
  box: PdfBox
): string {
  const id = crypto.randomUUID();
  addItem(ydoc, { type: 'redact', id, pageId, rects: [box] });
  usePdfUiStore.getState().setSelection([id]);
  showRedactNoticeOnce();
  return id;
}

/** Default 120 x 24 pt box at the page centre (keyboard placement). */
export function centerRedactBox(page: { width: number; height: number }): PdfBox {
  return pageCenterBox(page, REDACT_DEFAULTS.w, REDACT_DEFAULTS.h);
}
