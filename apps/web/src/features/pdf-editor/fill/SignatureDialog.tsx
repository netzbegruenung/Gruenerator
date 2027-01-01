import { Button, Dialog, DialogContent, DialogHeader, DialogTitle } from '@gruenerator/ui';
import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';

import { SIGNATURE_FONT, SIGNATURE_SPACE, type SignatureResult } from './signatureImage';

type Tab = 'drawn' | 'typed' | 'image';
const TABS: { id: Tab; label: string }[] = [
  { id: 'drawn', label: 'Zeichnen' },
  { id: 'typed', label: 'Tippen' },
  { id: 'image', label: 'Bild' },
];

export interface SignatureDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: (result: SignatureResult) => void;
}

function DrawPad({ paths, onChange }: { paths: number[][]; onChange: (p: number[][]) => void }) {
  const ref = useRef<SVGSVGElement>(null);
  const drawing = useRef(false);

  const point = (e: ReactPointerEvent) => {
    const rect = ref.current?.getBoundingClientRect();
    const w = rect && rect.width > 0 ? rect.width : SIGNATURE_SPACE.width;
    const h = rect && rect.height > 0 ? rect.height : SIGNATURE_SPACE.height;
    return [
      Math.round(((e.clientX - (rect?.left ?? 0)) / w) * SIGNATURE_SPACE.width * 10) / 10,
      Math.round(((e.clientY - (rect?.top ?? 0)) / h) * SIGNATURE_SPACE.height * 10) / 10,
    ];
  };

  return (
    <svg
      ref={ref}
      role="img"
      aria-label="Zeichenfläche für die Unterschrift"
      viewBox={`0 0 ${SIGNATURE_SPACE.width} ${SIGNATURE_SPACE.height}`}
      className="w-full border border-grey-300 rounded bg-background touch-none cursor-crosshair"
      style={{ aspectRatio: '3 / 1' }}
      onPointerDown={(e) => {
        drawing.current = true;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        onChange([...paths, point(e)]);
      }}
      onPointerMove={(e) => {
        if (!drawing.current || paths.length === 0) return;
        const last = paths[paths.length - 1]!;
        onChange([...paths.slice(0, -1), [...last, ...point(e)]]);
      }}
      onPointerUp={() => {
        drawing.current = false;
      }}
    >
      {paths.map((p, i) => (
        <polyline
          key={i}
          points={p.reduce((acc, v, j) => acc + (j % 2 ? `,${v}` : ` ${v}`), '').trim()}
          fill="none"
          stroke="currentColor"
          strokeWidth={2.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </svg>
  );
}

export function SignatureDialog({ open, onClose, onConfirm }: SignatureDialogProps) {
  const [tab, setTab] = useState<Tab>('drawn');
  const [paths, setPaths] = useState<number[][]>([]);
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);

  const ready = tab === 'drawn' ? paths.length > 0 : tab === 'typed' ? text.trim() !== '' : !!file;

  const confirm = () => {
    if (tab === 'drawn' && paths.length > 0) onConfirm({ mode: 'drawn', paths });
    else if (tab === 'typed' && text.trim() !== '') onConfirm({ mode: 'typed', text: text.trim() });
    else if (tab === 'image' && file) onConfirm({ mode: 'image', file });
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-[520px]">
        <DialogHeader>
          <DialogTitle>Unterschrift</DialogTitle>
        </DialogHeader>
        <div role="tablist" aria-label="Art der Unterschrift" className="flex gap-1">
          {TABS.map((t) => (
            <Button
              key={t.id}
              type="button"
              role="tab"
              variant={tab === t.id ? 'default' : 'outline'}
              size="sm"
              id={`pdfe-sig-tab-${t.id}`}
              aria-selected={tab === t.id}
              aria-controls="pdfe-sig-panel"
              tabIndex={tab === t.id ? 0 : -1}
              onClick={() => setTab(t.id)}
              onKeyDown={(e) => {
                const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
                if (!step) return;
                const at = TABS.findIndex((x) => x.id === t.id);
                const next = TABS[(at + step + TABS.length) % TABS.length]!;
                setTab(next.id);
                document.getElementById(`pdfe-sig-tab-${next.id}`)?.focus();
              }}
            >
              {t.label}
            </Button>
          ))}
        </div>
        <div id="pdfe-sig-panel" role="tabpanel" aria-labelledby={`pdfe-sig-tab-${tab}`}>
          {tab === 'drawn' && (
            <div className="flex flex-col gap-xs">
              <DrawPad paths={paths} onChange={setPaths} />
              <Button
                variant="outline"
                size="sm"
                className="self-start"
                onClick={() => setPaths([])}
              >
                Löschen
              </Button>
            </div>
          )}
          {tab === 'typed' && (
            <div className="flex flex-col gap-xs">
              <label htmlFor="pdfe-sig-text">Dein Name</label>
              <input
                id="pdfe-sig-text"
                type="text"
                value={text}
                onChange={(e) => setText(e.target.value)}
                className="border border-grey-300 rounded p-xs bg-background"
              />
              <p
                aria-hidden="true"
                className="text-[2rem] min-h-[3rem]"
                style={{ fontFamily: SIGNATURE_FONT }}
              >
                {text}
              </p>
            </div>
          )}
          {tab === 'image' && (
            <div className="flex flex-col gap-xs">
              <label htmlFor="pdfe-sig-file">Bild der Unterschrift (PNG oder JPEG)</label>
              <input
                id="pdfe-sig-file"
                type="file"
                accept="image/png,image/jpeg"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
            </div>
          )}
        </div>
        <div className="flex justify-end gap-xs">
          <Button variant="outline" onClick={onClose}>
            Abbrechen
          </Button>
          <Button disabled={!ready} onClick={confirm}>
            Übernehmen
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
