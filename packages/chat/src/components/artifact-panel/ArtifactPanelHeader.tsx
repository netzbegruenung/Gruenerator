'use client';

import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@gruenerator/ui';
import { ChevronDown, Maximize2, Minimize2, MoreHorizontal, X } from 'lucide-react';
import { useEffect } from 'react';

import { useArtifactLiveStore } from '../../stores/artifactLiveStore';

import { panelKindMeta, type PanelKind } from './panelKind';

import type { ComponentType, ReactNode } from 'react';

export interface ArtifactPanelAction {
  id: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  onSelect?: () => void;
  href?: string;
  disabled?: boolean;
}

export interface ArtifactPanelHeaderProps {
  kind: PanelKind;
  title: string;
  subtitle?: string;
  primaryAction?: ReactNode;
  /** Secondary actions: icon buttons, or the „Mehr“ menu in compact mode. */
  actions?: ArtifactPanelAction[];
  /** Content of a DropdownMenuContent opened by the title. Without it the title is plain text. */
  menu?: ReactNode;
  compact?: boolean;
  onClose: () => void;
  closeLabel?: string;
}

function ActionButton({ action }: { action: ArtifactPanelAction }) {
  const Icon = action.icon;
  if (action.href) {
    return (
      <Button variant="ghost" size="icon-sm" asChild>
        <a
          href={action.href}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={action.label}
          title={action.label}
        >
          <Icon className="size-4" />
        </a>
      </Button>
    );
  }
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={action.label}
      title={action.label}
      onClick={action.onSelect}
      disabled={action.disabled}
    >
      <Icon className="size-4" />
    </Button>
  );
}

function MoreMenu({ actions }: { actions: ArtifactPanelAction[] }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label="Mehr">
          <MoreHorizontal className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {actions.map((action) => {
          const Icon = action.icon;
          const body = (
            <>
              <Icon className="size-4" aria-hidden="true" />
              {action.label}
            </>
          );
          return action.href ? (
            <DropdownMenuItem key={action.id} asChild>
              <a href={action.href} target="_blank" rel="noopener noreferrer">
                {body}
              </a>
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem
              key={action.id}
              disabled={action.disabled}
              onSelect={() => action.onSelect?.()}
            >
              {body}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const TITLE_CLASS = 'truncate text-[15px] font-semibold leading-tight font-[Raleway]';

export function ArtifactPanelHeader({
  kind,
  title,
  subtitle,
  primaryAction,
  actions = [],
  menu,
  compact = false,
  onClose,
  closeLabel,
}: ArtifactPanelHeaderProps) {
  const meta = panelKindMeta(kind);
  const Icon = meta.Icon;
  const expanded = useArtifactLiveStore((state) => state.expanded);
  const setExpanded = useArtifactLiveStore((state) => state.setExpanded);

  // Escape leaves fullscreen — but only while it is on, and not when something
  // on top (a Radix dialog) already used the key.
  useEffect(() => {
    if (!expanded) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      setExpanded(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [expanded, setExpanded]);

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
        {/* A subtitle that only repeats the title („Sharepic“ / „Sharepic“) says nothing. */}
        {(subtitle ?? meta.label) !== title && (
          <span className="truncate text-xs text-foreground-muted">{subtitle ?? meta.label}</span>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {compact
          ? actions.length > 0 && <MoreMenu actions={actions} />
          : actions.map((action) => <ActionButton key={action.id} action={action} />)}
        {primaryAction}
        <span className="mx-1 h-5 w-px bg-border" aria-hidden="true" />
        {compact ? null : (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={expanded ? 'Vollbild beenden' : 'Vollbild'}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
          </Button>
        )}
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
