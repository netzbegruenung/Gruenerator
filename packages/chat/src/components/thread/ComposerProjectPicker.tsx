'use client';

import { useAuiState } from '@assistant-ui/react';
import { fetchItemUsage, itemUsageKey } from '@gruenerator/shared/api';
import { sortGroups, useUserGroups } from '@gruenerator/shared/groups';
import {
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  ResponsiveMenu,
  ResponsiveMenuItem,
  ResponsiveMenuSection,
} from '@gruenerator/ui';
import { useQuery } from '@tanstack/react-query';
import { Check, ChevronDown, FolderMinus, FolderOpen, Plus } from 'lucide-react';
import { memo, useMemo, useState } from 'react';

import { cn, composerActiveChipClass, composerActiveChipIconClass } from '../../lib/utils';
import { useAgentStore } from '../../stores/chatStore';

import { MenuSearchField } from './PlusMenu';

const NO_PROJECT = 'none';
// Eine Wahl im Composer darf länger liegen als die Übergabe von einer Projektseite.
const PICK_TTL_MS = 10 * 60_000;
const RECENT_LIMIT = 5;

type Project = { id: string; name: string };

/** Radix' Punkt links weicht dem Häkchen rechts, wie im Entwurf. */
const radioItemClass = 'pl-2 [&>span:first-child]:hidden';

/**
 * Projekt für einen NEUEN Chat, unter dem Composer der Startflächen. Die Wahl
 * landet als `pendingGroup` im Chat-Store — derselbe Weg wie „Neuer Chat in
 * <Projekt>“: der Thread wird beim ersten Senden MIT `groupId` angelegt. Oben
 * stehen die zuletzt genutzten Projekte (dieselbe Nutzung wie auf `/projekte`),
 * darunter der Rest nach letzter Aktivität.
 */
export const ComposerProjectPicker = memo(function ComposerProjectPicker({
  onCreateProject,
  className,
}: {
  onCreateProject?: () => void;
  className?: string;
}) {
  const isEmpty = useAuiState((s) => s.optional.thread?.isEmpty ?? false);
  const pendingGroup = useAgentStore((s) => s.pendingGroup);
  const setPendingGroup = useAgentStore((s) => s.setPendingGroup);
  const { data: groups } = useUserGroups();
  const { data: usage } = useQuery({
    queryKey: itemUsageKey('project'),
    queryFn: () => fetchItemUsage('project'),
    staleTime: 60_000,
  });
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  // Archivierte Projekte nehmen keine neuen Chats an (Server: `assertCanShareToGroup`).
  const ranked = useMemo<Project[]>(
    () =>
      sortGroups(
        (groups ?? []).filter((g) => !g.is_system && !g.archived_at),
        'recommended',
        usage ?? {}
      ),
    [groups, usage]
  );
  const { recent, rest } = useMemo(() => {
    const used = (id: string) => (usage instanceof Map ? usage.has(id) : !!usage?.[id]);
    const r = ranked.filter((p) => used(p.id)).slice(0, RECENT_LIMIT);
    const ids = new Set(r.map((p) => p.id));
    return { recent: r, rest: ranked.filter((p) => !ids.has(p.id)) };
  }, [ranked, usage]);

  if (!isEmpty || ranked.length === 0) return null;

  const activeId =
    pendingGroup && pendingGroup.expiresAt > Date.now() ? pendingGroup.id : NO_PROJECT;
  const current = ranked.find((p) => p.id === activeId) ?? null;
  const value = current ? current.id : NO_PROJECT;

  const pick = (id: string) => {
    setPendingGroup(
      id === NO_PROJECT ? null : id,
      id === pendingGroup?.id && pendingGroup.teamShared,
      PICK_TTL_MS
    );
    setOpen(false);
  };
  const createProject = () => {
    setOpen(false);
    onCreateProject?.();
  };
  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) setQuery('');
  };

  const needle = query.trim().toLocaleLowerCase('de');
  const matches = needle
    ? ranked.filter((p) => p.name.toLocaleLowerCase('de').includes(needle))
    : null;

  const desktopItem = (p: Project) => (
    <DropdownMenuRadioItem key={p.id} value={p.id} className={radioItemClass}>
      <FolderOpen className="h-3.5 w-3.5" aria-hidden />
      <span className="flex-1 truncate">{p.name}</span>
      {p.id === value && (
        <Check className="h-3.5 w-3.5 text-primary-600 dark:text-primary-400" aria-hidden />
      )}
    </DropdownMenuRadioItem>
  );

  const desktopContent = (
    <>
      <MenuSearchField
        value={query}
        onChange={setQuery}
        autoFocus
        label="Projekte durchsuchen"
        placeholder="Projekte durchsuchen"
      />
      <div role="menu" aria-orientation="vertical" aria-label="Projekt">
        {/* Nur die Liste scrollt: so bleiben Suche und „Neues Projekt“ sichtbar,
            und das Menü passt unter den Composer, statt ihn zu überdecken. */}
        <DropdownMenuRadioGroup
          value={value}
          onValueChange={pick}
          className="max-h-[16rem] overflow-y-auto"
        >
          {matches ? (
            matches.length > 0 ? (
              matches.map(desktopItem)
            ) : (
              <p className="px-2 py-3 text-sm text-foreground-muted">
                Nichts gefunden für „{query.trim()}“
              </p>
            )
          ) : (
            <>
              <DropdownMenuRadioItem value={NO_PROJECT} className={radioItemClass}>
                <FolderMinus className="h-3.5 w-3.5" aria-hidden />
                <span className="flex-1">Kein Projekt</span>
                {value === NO_PROJECT && (
                  <Check
                    className="h-3.5 w-3.5 text-primary-600 dark:text-primary-400"
                    aria-hidden
                  />
                )}
              </DropdownMenuRadioItem>
              {recent.length > 0 && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel className="text-xs text-foreground-muted">
                    Zuletzt genutzt
                  </DropdownMenuLabel>
                  {recent.map(desktopItem)}
                </>
              )}
              {rest.length > 0 && (
                <>
                  <DropdownMenuSeparator />
                  {rest.map(desktopItem)}
                </>
              )}
            </>
          )}
        </DropdownMenuRadioGroup>
        {onCreateProject && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={createProject}>
              <Plus className="h-3.5 w-3.5" aria-hidden />
              <span className="flex-1">Neues Projekt</span>
            </DropdownMenuItem>
          </>
        )}
      </div>
    </>
  );

  const mobileItem = (p: Project) => (
    <ResponsiveMenuItem
      key={p.id}
      icon={<FolderOpen />}
      active={p.id === value}
      onClick={() => pick(p.id)}
    >
      <span className="block truncate">{p.name}</span>
    </ResponsiveMenuItem>
  );

  const mobileContent = (
    <>
      <ResponsiveMenuSection title="Projekt">
        <ResponsiveMenuItem
          icon={<FolderMinus />}
          active={value === NO_PROJECT}
          onClick={() => pick(NO_PROJECT)}
        >
          Kein Projekt
        </ResponsiveMenuItem>
      </ResponsiveMenuSection>
      {recent.length > 0 && (
        <ResponsiveMenuSection title="Zuletzt genutzt">
          {recent.map(mobileItem)}
        </ResponsiveMenuSection>
      )}
      {rest.length > 0 && (
        <ResponsiveMenuSection title={recent.length > 0 ? 'Weitere Projekte' : 'Projekte'}>
          {rest.map(mobileItem)}
        </ResponsiveMenuSection>
      )}
      {onCreateProject && (
        <ResponsiveMenuItem icon={<Plus />} onClick={createProject}>
          Neues Projekt
        </ResponsiveMenuItem>
      )}
    </>
  );

  return (
    <ResponsiveMenu
      open={open}
      onOpenChange={handleOpenChange}
      sheetTitle="Projekt wählen"
      dropdownSide="bottom"
      dropdownClassName="w-[22rem]"
      dropdownRole="dialog"
      trigger={
        <button
          type="button"
          className={cn(
            current
              ? composerActiveChipClass()
              : 'inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm text-foreground-muted transition-colors hover:bg-grey-100 hover:text-foreground dark:hover:bg-grey-800',
            'max-w-[16rem]',
            className
          )}
        >
          <span className="sr-only">Projekt für diesen Chat:</span>
          <FolderOpen className={current ? composerActiveChipIconClass : 'h-4 w-4'} aria-hidden />
          <span className="truncate">{current ? current.name : 'Projekt'}</span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden />
        </button>
      }
      desktopContent={desktopContent}
      mobileContent={mobileContent}
    />
  );
});
