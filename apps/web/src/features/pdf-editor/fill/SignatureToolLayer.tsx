import { useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { useParams } from 'react-router-dom';

import { placeSignatureImage } from '../mutations/fields';
import { type PageLayerContext, type PdfPageInfo } from '../pageLayers';
import { usePdfUiStore } from '../pdfUiStore';

import { toPageSpace } from './pageSpace';
import { SignatureDialog } from './SignatureDialog';
import { signatureToPng, uploadSignatureImage, type SignatureResult } from './signatureImage';

/** Signature box on the page, in PDF points (the PNG is 3:1). */
const BOX = { w: 150, h: 50 } as const;

/**
 * The tool "Unterschrift": a click (or Enter) on the page picks the spot, the
 * dialog makes the signature, which lands as an `image` item.
 */
export function SignatureToolLayer({ page, ctx }: { page: PdfPageInfo; ctx: PageLayerContext }) {
  const tool = usePdfUiStore((s) => s.tool);
  const mode = usePdfUiStore((s) => s.mode);
  const setTool = usePdfUiStore((s) => s.setTool);
  const { id: documentId = '' } = useParams<{ id: string }>();
  const [spot, setSpot] = useState<{ x: number; y: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  const active = tool === 'signature' && mode === 'edit' && !ctx.readOnly;
  if (!active && !spot) return null;

  const pick = (e: MouseEvent) => {
    const sheet = ref.current?.closest('.pdfe-overlay')?.getBoundingClientRect();
    const keyboard = e.detail === 0;
    setSpot(
      keyboard || !sheet
        ? { x: page.width / 2, y: page.height / 2 }
        : toPageSpace(
            { x: e.clientX - sheet.left, y: e.clientY - sheet.top },
            { width: page.width, height: page.height, rotation: page.rotation, scale: page.scale }
          )
    );
  };

  const place = async (result: SignatureResult) => {
    const at = spot ?? { x: page.width / 2, y: page.height / 2 };
    setSpot(null);
    try {
      const imageId = await uploadSignatureImage(documentId, await signatureToPng(result));
      placeSignatureImage(
        ctx.ydoc,
        page.pageId,
        {
          x: Math.min(Math.max(0, at.x - BOX.w / 2), Math.max(0, page.width - BOX.w)),
          y: Math.min(Math.max(0, at.y - BOX.h / 2), Math.max(0, page.height - BOX.h)),
          ...BOX,
        },
        imageId
      );
      setTool('select');
    } catch {
      const { toast } = await import('sonner');
      toast.error('Unterschrift konnte nicht gesetzt werden');
    }
  };

  return (
    <div ref={ref} className="absolute inset-0">
      {active && (
        <div
          role="button"
          tabIndex={0}
          aria-label={`Unterschrift auf Seite ${page.index + 1} platzieren`}
          className="absolute inset-0 cursor-crosshair"
          onClick={pick}
          onKeyDown={(e: KeyboardEvent<HTMLDivElement>) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setSpot({ x: page.width / 2, y: page.height / 2 });
            }
          }}
        />
      )}
      <SignatureDialog
        open={!!spot}
        onClose={() => setSpot(null)}
        onConfirm={(r) => void place(r)}
      />
    </div>
  );
}
