import { type GroupSummary, pickRecentEntries } from '@gruenerator/shared/groups';
import { useMemo } from 'react';

import { SYSTEM_NOTEBOOKS, type NotebookConfigEntry } from '../../notebook/config/notebooksConfig';
import { useItemUsage } from '../../usage/useItemUsage';

import { NotebookRow, SystemNotebookRow, useMyNotebooks } from './notebookEntries';
import { type ProjekteEntry } from './ProjekteEntries';
import { ProjektRow } from './ProjektRow';

import type { NotebookCollection } from '@/types/notebook';

const RECENT_COUNT = 20;

type RecentNotebook =
  | { id: string; source: 'own' | 'shared'; collection: NotebookCollection }
  | { id: string; source: 'system'; entry: NotebookConfigEntry };

/**
 * „Zuletzt" auf `/projekte`: die zuletzt genutzten Projekte und Notebooks
 * gemischt — eigene, geteilte und System-Notebooks —, nach dem letzten Öffnen
 * bzw. Chat. Was nie genutzt wurde, steht nur unter den anderen Tabs bzw.
 * im Marktplatz.
 */
export function useRecentEntries(projekte: GroupSummary[]): ProjekteEntry[] {
  const { data: projectUsage } = useItemUsage('project');
  const { data: notebookUsage } = useItemUsage('notebook');
  const notebooks = useMyNotebooks();

  return useMemo(() => {
    const candidates: RecentNotebook[] = [
      ...notebooks.own.map((c) => ({ id: c.id, source: 'own' as const, collection: c })),
      ...notebooks.shared.map((c) => ({ id: c.id, source: 'shared' as const, collection: c })),
      // Nur was diese Instanz anbietet — dieselbe Liste wie die Galerie auf /wissen.
      ...SYSTEM_NOTEBOOKS.map((entry) => ({ id: entry.id, source: 'system' as const, entry })),
    ];
    return pickRecentEntries(projekte, candidates, projectUsage, notebookUsage, RECENT_COUNT).map(
      (e): ProjekteEntry => {
        if (e.kind === 'project') return projektEntry(e.item);
        const item = e.item;
        if (item.source === 'system') {
          return {
            key: e.key,
            title: item.entry.title,
            render: (isMixed) => <SystemNotebookRow entry={item.entry} isMixed={isMixed} />,
          };
        }
        return {
          key: e.key,
          title: item.collection.name,
          render: (isMixed) => (
            <NotebookRow
              collection={item.collection}
              isOwn={item.source === 'own'}
              isMixed={isMixed}
            />
          ),
        };
      }
    );
  }, [projekte, projectUsage, notebookUsage, notebooks.own, notebooks.shared]);
}

export function projektEntry(projekt: GroupSummary): ProjekteEntry {
  return {
    key: projekt.id,
    title: projekt.name,
    render: (isMixed) => <ProjektRow projekt={projekt} kind={isMixed ? 'Projekt' : null} />,
  };
}
