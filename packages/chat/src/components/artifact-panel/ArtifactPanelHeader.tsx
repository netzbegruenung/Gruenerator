'use client';

import { Button, DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@gruenerator/ui';
import { ChevronDown, X } from 'lucide-react';

import { panelKindMeta, type PanelKind } from './panelKind';

import type { ReactNode } from 'react';

export interface ArtifactPanelHeaderProps {
  kind: PanelKind;
  title: string;
  subtitle?: string;
  primaryAction?: ReactNode;
  actions?: ReactNode;
  /** Content of a DropdownMenuContent opened by the title. Without it the title is plain text. */
  menu?: ReactNode;
  compact?: boolean;
  onClose: () => void;
  closeLabel?: string;
}

const TITLE_CLASS = 'truncate text-[15px] font-semibold leading-tight font-[Raleway]';

export function ArtifactPanelHeader({
  kind,
  title,
  subtitle,
  primaryAction,
  actions,
  menu,
  compact = false,
  onClose,
  closeLabel,
}: ArtifactPanelHeaderProps) {
  const meta = panelKindMeta(kind);
  const Icon = meta.Icon;

  return (
    <div className="flex h-[52px] shrink-0 items-center gap-2 border-b border-border bg-background px-3">
      <span
        className="flex size-6 shrink-0 items-center justify-center rounded-md"
        style={{ backgroundColor: meta.bg, color: meta.color }}
        aria-hidden="true"
      >
        <Icon className="size-3.5" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col">
        {menu ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              className={`${TITLE_CLASS} flex min-w-0 items-center gap-1 text-left`}
            >
              <span className="truncate">{title}</span>
              <ChevronDown className="size-3.5 shrink-0" aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">{menu}</DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <span className={TITLE_CLASS}>{title}</span>
        )}
        <span className="truncate text-xs text-foreground-muted">{subtitle ?? meta.label}</span>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {compact ? null : actions}
        {primaryAction}
        <span className="mx-1 h-5 w-px bg-border" aria-hidden="true" />
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={closeLabel ?? 'Seitenleiste schließen'}
          onClick={onClose}
        >
          <X className="size-4" />
        </Button>
      </div>
    </div>
  );
}
