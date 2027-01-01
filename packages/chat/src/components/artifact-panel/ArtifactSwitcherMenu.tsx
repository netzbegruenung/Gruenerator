'use client';

import { type ArtifactExportFormat } from '@gruenerator/contracts';
import {
  DropdownMenuCheckboxItem,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from '@gruenerator/ui';
import { Copy, Download, ExternalLink, Link as LinkIcon, Pencil } from 'lucide-react';
import { useState } from 'react';

import {
  openThreadArtifact,
  threadArtifactKey,
  useArtifactLiveStore,
  type ThreadArtifactRef,
} from '../../stores/artifactLiveStore';
import { useChatConfigStore } from '../../stores/chatConfigStore';

import {
  artifactActionTarget,
  canRenameArtifact,
  useDuplicatingStore,
  artifactShareTarget,
  exportFormatsFor,
  duplicateArtifact,
  renameArtifact,
  type ArtifactActionTarget,
} from './artifactActions';
import { artifactPanelKind, panelKindMeta, sharepicHeading, type PanelKind } from './panelKind';

import type { ReactNode } from 'react';

const EXPORT_LABELS: Record<ArtifactExportFormat, string> = {
  docx: 'Als Word (.docx)',
  pdf: 'Als PDF',
  odt: 'Als OpenDocument (.odt)',
  md: 'Als Markdown (.md)',
  txt: 'Als Text (.txt)',
  xlsx: 'Als Excel (.xlsx)',
  ods: 'Als OpenDocument (.ods)',
  csv: 'Aktives Blatt als CSV',
};

function describe(ref: ThreadArtifactRef): { kind: PanelKind; title: string } {
  if (ref.kind === 'artifact') {
    return { kind: artifactPanelKind(ref.artifact), title: ref.artifact.title };
  }
  const { variant } = ref;
  const deck = Boolean(variant.pages?.length);
  return {
    kind: deck ? 'karussell' : 'sharepic',
    title: sharepicHeading(variant, deck ? 'Karussell' : 'Sharepic').title,
  };
}

function RenameField({ target, onDone }: { target: ArtifactActionTarget; onDone: () => void }) {
  const [value, setValue] = useState(target.title);
  return (
    <input
      // eslint-disable-next-line jsx-a11y/no-autofocus -- search inside a menu opened by the user
      autoFocus
      aria-label="Titel"
      value={value}
      onChange={(event) => setValue(event.target.value)}
      onKeyDown={(event) => {
        // Keep typeahead and the header's Escape listener out of this field.
        event.stopPropagation();
        if (event.key === 'Enter') {
          event.preventDefault();
          void renameArtifact(target, value).then((saved) => {
            if (saved || !value.trim()) onDone();
          });
        } else if (event.key === 'Escape') {
          event.preventDefault();
          onDone();
        }
      }}
      className="mx-1 my-1 w-[calc(100%-0.5rem)] rounded-md border border-border bg-background px-2 py-1 text-sm"
    />
  );
}

/** Menu body for the panel title: the thread's artifacts, the open one checked. */
export function ArtifactSwitcherMenu({
  currentKey,
  onExport,
}: {
  currentKey: string;
  /** Sends the export command to the docked editor; omit where nothing is docked. */
  onExport?: (format: ArtifactExportFormat) => void;
}) {
  const copyArtifactLink = useChatConfigStore((state) => state.copyArtifactLink);
  const history = useArtifactLiveStore((state) => state.history);
  const current = history.find((ref) => threadArtifactKey(ref) === currentKey);
  const url =
    current?.kind === 'artifact' && current.artifact.type === 'document'
      ? current.artifact.url
      : null;

  const target = current ? artifactActionTarget(current) : null;
  const shareTarget = current ? artifactShareTarget(current) : null;
  const formats = current && onExport ? exportFormatsFor(current) : [];
  const duplicating = useDuplicatingStore((state) => state.pending);
  const [renaming, setRenaming] = useState(false);

  return (
    <>
      {history.map((ref) => {
        const key = threadArtifactKey(ref);
        const { kind, title } = describe(ref);
        const meta = panelKindMeta(kind);
        const Icon = meta.Icon;
        return (
          <DropdownMenuCheckboxItem
            key={key}
            checked={key === currentKey}
            indicatorSide="right"
            onSelect={() => openThreadArtifact(ref)}
          >
            <span
              className="flex size-6 shrink-0 items-center justify-center rounded-md"
              style={{ backgroundColor: meta.bg, color: meta.color }}
              aria-hidden="true"
            >
              <Icon className="size-3.5" />
            </span>
            <span className="max-w-[16rem] truncate">{title}</span>
          </DropdownMenuCheckboxItem>
        );
      })}
      {target ? (
        <>
          <DropdownMenuSeparator />
          {current && canRenameArtifact(current) ? (
            renaming ? (
              <RenameField target={target} onDone={() => setRenaming(false)} />
            ) : (
              <DropdownMenuItem
                onSelect={(event) => {
                  event.preventDefault();
                  setRenaming(true);
                }}
              >
                <Pencil className="size-4" aria-hidden="true" />
                Umbenennen
              </DropdownMenuItem>
            )
          ) : null}
          <DropdownMenuItem disabled={duplicating} onSelect={() => void duplicateArtifact(target)}>
            <Copy className="size-4" aria-hidden="true" />
            Duplizieren
          </DropdownMenuItem>
        </>
      ) : null}
      {(copyArtifactLink && shareTarget) || formats.length > 0 ? (
        <>
          <DropdownMenuSeparator />
          {copyArtifactLink && shareTarget ? (
            <DropdownMenuItem onSelect={() => void copyArtifactLink(shareTarget)}>
              <LinkIcon className="size-4" aria-hidden="true" />
              Link kopieren
            </DropdownMenuItem>
          ) : null}
          {formats.length > 0 && onExport ? (
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <Download className="size-4" aria-hidden="true" />
                Exportieren
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                {formats.map((format) => (
                  <DropdownMenuItem key={format} onSelect={() => onExport(format)}>
                    {EXPORT_LABELS[format]}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          ) : null}
        </>
      ) : null}
      {url ? (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild>
            <a href={url} target="_blank" rel="noopener noreferrer">
              <ExternalLink className="size-4" aria-hidden="true" />
              In neuem Tab öffnen
            </a>
          </DropdownMenuItem>
        </>
      ) : null}
    </>
  );
}

/** The header's `menu`, or undefined while there is nothing to switch to or open. */
export function useArtifactSwitcherMenu(
  currentKey: string,
  hasUrl = false,
  onExport?: (format: ArtifactExportFormat) => void
): ReactNode | undefined {
  const count = useArtifactLiveStore((state) => state.history.length);
  const hasActions = useArtifactLiveStore((state) =>
    state.history.some((ref) => threadArtifactKey(ref) === currentKey && artifactActionTarget(ref))
  );
  return count > 1 || hasUrl || hasActions ? (
    <ArtifactSwitcherMenu currentKey={currentKey} onExport={onExport} />
  ) : undefined;
}
