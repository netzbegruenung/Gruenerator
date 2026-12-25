import { type FUniver } from '@gruenerator/sheets';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@gruenerator/ui';
import { useMemo } from 'react';
import { FiCrosshair, FiDownload, FiMoreHorizontal } from 'react-icons/fi';
import { toast } from 'sonner';

import { downloadActiveWorkbook, type SheetDownloadFormat } from './exportSheetToXlsx';
import { createSheetMenuActions } from './sheetMenuActions';

interface SheetFormatMenuProps {
  univerAPI: FUniver;
  /** Document title — used as the exported filename. */
  documentTitle?: string;
}

/**
 * The few sheet actions Univer's own ribbon does NOT surface.
 *
 * Everything else this menu used to carry — filter, sort, data validation,
 * conditional formatting, insert table, find & replace — now lives in the
 * native ribbon's "Daten" tab, so duplicating it here would only be a second,
 * worse entry point. What is left has no ribbon entry: the crosshair sits in
 * the footer menu (which we hide), and the .xlsx export is ours (Univer Pro's
 * exchange client is not licensed).
 */
/**
 * The menu's two actions, shared with the app's native "…" menu so both run
 * the same code. `null` until the Univer instance is live.
 */
export function useSheetFormatActions(
  univerAPI: FUniver | null,
  documentTitle?: string
): { toggleCrosshair: () => void; exportAs: (format: SheetDownloadFormat) => void } | null {
  return useMemo(() => {
    if (!univerAPI) return null;
    const actions = createSheetMenuActions(univerAPI);
    return {
      toggleCrosshair: actions.toggleCrosshair,
      exportAs: (format: SheetDownloadFormat) => {
        downloadActiveWorkbook(univerAPI, documentTitle ?? 'Tabelle', format).catch(() =>
          toast.error('Export fehlgeschlagen.')
        );
      },
    };
  }, [univerAPI, documentTitle]);
}

export const SHEET_DOWNLOADS: ReadonlyArray<{ format: SheetDownloadFormat; label: string }> = [
  { format: 'xlsx', label: 'Als Excel (.xlsx) herunterladen' },
  { format: 'ods', label: 'Als OpenDocument (.ods) herunterladen' },
  // One sheet, values only — the label says so, the file cannot.
  { format: 'csv', label: 'Aktives Blatt als CSV herunterladen' },
];

export function SheetFormatMenu({ univerAPI, documentTitle }: SheetFormatMenuProps) {
  const actions = useSheetFormatActions(univerAPI, documentTitle);
  if (!actions) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="glass-btn" aria-label="Weitere Aktionen" title="Weitere Aktionen">
          <FiMoreHorizontal />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel>Ansicht</DropdownMenuLabel>
        <DropdownMenuItem onClick={actions.toggleCrosshair}>
          <FiCrosshair className="mr-2 h-4 w-4" />
          Fadenkreuz
        </DropdownMenuItem>

        <DropdownMenuSeparator />
        <DropdownMenuLabel>Datei</DropdownMenuLabel>
        {SHEET_DOWNLOADS.map(({ format, label }) => (
          <DropdownMenuItem key={format} onClick={() => actions.exportAs(format)}>
            <FiDownload className="mr-2 h-4 w-4" />
            {label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
