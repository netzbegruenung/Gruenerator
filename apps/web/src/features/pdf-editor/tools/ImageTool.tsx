import { useRef, useState } from 'react';
import { useParams } from 'react-router-dom';

import { platformFetch } from '../../../utils/platformFetch';
import { pageCenterBox } from '../geometry';
import { addItem } from '../mutations/items';
import { usePdfUiStore } from '../pdfUiStore';

import { clamp, pagePoint, toolSurfaceStyle, type ToolProps } from './toolSupport';

import type { Point } from '../geometry';

const MAX_BYTES = 10 * 1024 * 1024;
const MAX_WIDTH = 240;

async function naturalSize(file: File): Promise<{ w: number; h: number }> {
  try {
    const bitmap = await createImageBitmap(file);
    const size = { w: bitmap.width, h: bitmap.height };
    bitmap.close();
    return size;
  } catch {
    return { w: 4, h: 3 };
  }
}

async function notify(message: string) {
  const { toast } = await import('sonner');
  toast.error(message);
}

/** A click picks the spot, the file dialog picks the picture; the file goes to `POST …/images`. */
export function ImageTool({ page, ctx, view, pageNumber }: ToolProps & { pageNumber: number }) {
  const { id: documentId } = useParams<{ id: string }>();
  const input = useRef<HTMLInputElement>(null);
  const [spot, setSpot] = useState<Point>({ x: 0, y: 0 });

  const upload = async (file: File) => {
    if (!documentId) return;
    if (file.size > MAX_BYTES) {
      await notify('Das Bild ist größer als 10 MB.');
      return;
    }
    const body = new FormData();
    body.append('file', file);
    try {
      const res = await platformFetch(`/api/pdf-documents/${documentId}/images`, {
        method: 'POST',
        body,
        credentials: 'include',
      });
      if (!res.ok) throw new Error(String(res.status));
      const { imageId } = (await res.json()) as { imageId: string };
      const size = await naturalSize(file);
      const w = Math.min(MAX_WIDTH, page.width, size.w);
      const h = w * (size.h / size.w);
      const id = crypto.randomUUID();
      addItem(ctx.ydoc, {
        type: 'image',
        id,
        pageId: page.pageId,
        box: {
          x: clamp(spot.x, 0, Math.max(0, page.width - w)),
          y: clamp(spot.y, 0, Math.max(0, page.height - h)),
          w,
          h,
        },
        imageId,
      });
      usePdfUiStore.getState().setSelection([id]);
      usePdfUiStore.getState().setTool('select');
    } catch {
      await notify('Das Bild konnte nicht hochgeladen werden. Es muss ein PNG oder JPEG sein.');
    }
  };

  return (
    <>
      <button
        type="button"
        data-testid="pdfe-tool-image"
        aria-label={`Bild auf Seite ${pageNumber}: Eingabetaste wählt ein Bild für die Seitenmitte`}
        style={{
          ...toolSurfaceStyle,
          cursor: 'copy',
          background: 'transparent',
          border: 0,
          padding: 0,
        }}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          const c = pageCenterBox(page, 0, 0);
          setSpot({ x: c.x, y: c.y });
          input.current?.click();
        }}
        onClick={(e) => {
          if (e.detail === 0) return; // keyboard "click" is handled by onKeyDown
          setSpot(pagePoint(e, view));
          input.current?.click();
        }}
      />
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg"
        hidden
        aria-label="Bilddatei wählen"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void upload(file);
        }}
      />
    </>
  );
}
