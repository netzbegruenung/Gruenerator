'use client';

import { DropdownMenuCheckboxItem, DropdownMenuItem, DropdownMenuSeparator } from '@gruenerator/ui';
import { ExternalLink } from 'lucide-react';

import {
  openThreadArtifact,
  threadArtifactKey,
  useArtifactLiveStore,
  type ThreadArtifactRef,
} from '../../stores/artifactLiveStore';

import { artifactPanelKind, panelKindMeta, sharepicHeading, type PanelKind } from './panelKind';

import type { ReactNode } from 'react';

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

/** Menu body for the panel title: the thread's artifacts, the open one checked. */
export function ArtifactSwitcherMenu({ currentKey }: { currentKey: string }) {
  const history = useArtifactLiveStore((state) => state.history);
  const current = history.find((ref) => threadArtifactKey(ref) === currentKey);
  const url =
    current?.kind === 'artifact' && current.artifact.type === 'document'
      ? current.artifact.url
      : null;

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
export function useArtifactSwitcherMenu(currentKey: string, hasUrl = false): ReactNode | undefined {
  const count = useArtifactLiveStore((state) => state.history.length);
  return count > 1 || hasUrl ? <ArtifactSwitcherMenu currentKey={currentKey} /> : undefined;
}
