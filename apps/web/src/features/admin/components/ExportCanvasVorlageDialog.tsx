import {
  canvasFormatIdSchema,
  canvasVorlageFileEntrySchema,
  seitenFormatOf,
  type CanvasVorlageFileEntry,
} from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { slugifyName } from '@gruenerator/shared/utils';
import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  FieldError,
  Input,
  Label,
  Textarea,
  toast,
} from '@gruenerator/ui';
import { useId, useState, type FormEvent, type JSX } from 'react';

import { useAuthStore } from '../../../stores/authStore';
import { downloadBlob } from '../../../utils/downloadFile';

const THUMB_WIDTH = 540;

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

/** The canvas id from a pasted editor link (`/studio/canvas/<id>`) or the bare id. */
export function canvasIdFrom(input: string): string | null {
  return UUID_RE.exec(input)?.[0]?.toLowerCase() ?? null;
}

async function webpThumb(dataUrl: string): Promise<Blob> {
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = THUMB_WIDTH;
  canvas.height = Math.round((img.naturalHeight / img.naturalWidth) * THUMB_WIDTH);
  canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('webp'))), 'image/webp', 0.85)
  );
}

/**
 * Instance admins: a design as a Grünerator-Vorlage — the catalogue entry
 * (`<id>.json`, into `sharepic-vorlagen/canvas/<land>.json`) and its preview
 * (`<id>.webp`, into `thumbs/canvas/`) of the private content repo. The design
 * is read by link, its pages live from the collab doc; the preview shows the
 * first page. Lives in the admin center rather than the editor's top bar,
 * where its icon read as a second share button.
 */
export function ExportCanvasVorlageDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}): JSX.Element {
  const locale = useAuthStore((s) => s.locale);
  const [link, setLink] = useState('');
  const [titel, setTitel] = useState('');
  const [beschreibung, setBeschreibung] = useState('');
  const [transparent, setTransparent] = useState(false);
  const [busy, setBusy] = useState(false);
  const linkId = useId();
  const titelId = useId();
  const beschreibungId = useId();
  const transparentId = useId();

  const canvasId = canvasIdFrom(link);
  const linkError = link.trim() !== '' && !canvasId ? 'Im Link steht keine Canvas-ID.' : null;

  const exportVorlage = async (e: FormEvent) => {
    e.preventDefault();
    if (!canvasId) return;
    setBusy(true);
    try {
      const canvas = await getContractsClient().canvas.get({ params: { id: canvasId } });
      if (canvas.status !== 200) {
        toast.error(
          canvas.status === 404 || canvas.status === 403
            ? 'Diesen Canvas gibt es nicht, oder du hast keinen Zugriff darauf.'
            : 'Der Canvas konnte nicht geladen werden.'
        );
        return;
      }
      const format = canvasFormatIdSchema.safeParse(canvas.body.format);
      if (!format.success) {
        toast.error(`Export nicht möglich: Format „${canvas.body.format}“ ist unbekannt.`);
        return;
      }
      // Sharepic sizes are built from Seiten; a whole Vorlage there would never be offered.
      if (seitenFormatOf(format.data)) {
        toast.error('Sharepic-Größen bekommen Seiten-Vorlagen, keine ganzen Grünerator-Vorlagen.');
        return;
      }
      // Loaded on export, not with the admin center: the renderer pulls in the sharepic composer.
      const [{ loadCanvasPages }, { renderSharepicToImage }] = await Promise.all([
        import('../../image-studio/eigeneVorlagen'),
        import('../../image-studio/renderSharepicToImage'),
      ]);
      const pages = await loadCanvasPages(canvasId);
      const entry: CanvasVorlageFileEntry = {
        id: slugifyName(titel, 'vorlage'),
        titel: titel.trim(),
        beschreibung: beschreibung.trim(),
        format: format.data,
        pages,
      };
      const parsed = canvasVorlageFileEntrySchema.safeParse(entry);
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        toast.error(`Export nicht möglich: ${issue?.path.join('.')} ${issue?.message ?? ''}`);
        return;
      }
      const first = parsed.data.pages[0]!;
      const dataUrl = await renderSharepicToImage(first.configId, first.state, {
        formatId: format.data,
        transparent,
      });
      if (!dataUrl) throw new Error('capture');
      await downloadBlob(
        new Blob([`${JSON.stringify(parsed.data, null, 2)}\n`], { type: 'application/json' }),
        `${entry.id}.json`
      );
      await downloadBlob(await webpThumb(dataUrl), `${entry.id}.webp`);
      toast.success(
        `„${entry.titel}“ exportiert – Eintrag in canvas/${locale === 'de-AT' ? 'at' : 'de'}.json, Bild in thumbs/canvas/.`
      );
      onOpenChange(false);
    } catch {
      toast.error('Der Export hat nicht geklappt.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="flex flex-col gap-md sm:max-w-[440px]">
        <DialogTitle className="m-0 text-lg font-semibold">
          Als Grünerator-Vorlage exportieren
        </DialogTitle>
        <DialogDescription className="m-0 text-sm text-muted-foreground">
          Lädt den Katalog-Eintrag und das Vorschaubild für das interne Repo herunter. Das
          Vorschaubild zeigt die erste Seite.
        </DialogDescription>
        <form onSubmit={(e) => void exportVorlage(e)} className="flex flex-col gap-md">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={linkId}>Link zum Canvas</Label>
            <Input
              id={linkId}
              value={link}
              required
              placeholder="https://…/studio/canvas/…"
              aria-invalid={linkError !== null}
              {...(linkError ? { 'aria-describedby': `${linkId}-error` } : {})}
              onChange={(e) => setLink(e.target.value)}
            />
            <FieldError id={`${linkId}-error`} className="m-0 text-xs text-destructive">
              {linkError}
            </FieldError>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={titelId}>Titel</Label>
            <Input
              id={titelId}
              value={titel}
              maxLength={80}
              required
              onChange={(e) => setTitel(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={beschreibungId}>Beschreibung</Label>
            <Textarea
              id={beschreibungId}
              value={beschreibung}
              maxLength={280}
              rows={3}
              onChange={(e) => setBeschreibung(e.target.value)}
            />
          </div>
          <div className="flex items-center gap-sm">
            <Checkbox
              id={transparentId}
              checked={transparent}
              onCheckedChange={(v) => setTransparent(v === true)}
            />
            <Label htmlFor={transparentId}>Vorschau ohne Hintergrund (für Sticker)</Label>
          </div>
          <div className="flex justify-end gap-sm">
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={() => onOpenChange(false)}
            >
              Abbrechen
            </Button>
            <Button type="submit" variant="brand" disabled={busy || !canvasId || !titel.trim()}>
              {busy ? 'Wird exportiert …' : 'Exportieren'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
