import { type GroupSummary, pickRecentEntries } from '@gruenerator/shared/groups';
import { OverviewGrid, OverviewSection } from '@gruenerator/ui';
import { useMemo } from 'react';

import { SYSTEM_NOTEBOOKS, type NotebookConfigEntry } from '../../notebook/config/notebooksConfig';
import { useItemUsage } from '../../usage/useItemUsage';

import { ProjektCard } from './ProjektCard';
import { NotebookCard, SystemNotebookCard, useMyNotebooks } from './ProjekteNotebooksSection';

import type { NotebookCollection } from '@/types/notebook';

type RecentNotebook =
  | { id: string; source: 'own' | 'shared'; collection: NotebookCollection }
  | { id: string; source: 'system'; entry: NotebookConfigEntry };

/**
 * „Zuletzt" oben auf `/projekte`: die zuletzt genutzten Projekte und Notebooks
 * gemischt — eigene, geteilte und System-Notebooks —, nach dem letzten Öffnen
 * bzw. Chat. Was nie genutzt wurde, steht nur in den Abschnitten darunter bzw.
 * im Marktplatz; ohne Nutzung bleibt die Reihe ganz weg.
 */
export function ProjekteRecentSection({ projekte }: { projekte: GroupSummary[] }) {
  const { data: projectUsage } = useItemUsage('project');
  const { data: notebookUsage } = useItemUsage('notebook');
  const notebooks = useMyNotebooks();

  const entries = useMemo(() => {
    const candidates: RecentNotebook[] = [
      ...notebooks.own.map((c) => ({ id: c.id, source: 'own' as const, collection: c })),
      ...notebooks.shared.map((c) => ({ id: c.id, source: 'shared' as const, collection: c })),
      // Nur was diese Instanz anbietet — dieselbe Liste wie die Galerie auf /wissen.
      ...SYSTEM_NOTEBOOKS.map((entry) => ({ id: entry.id, source: 'system' as const, entry })),
    ];
    return pickRecentEntries(projekte, candidates, projectUsage, notebookUsage);
  }, [projekte, projectUsage, notebookUsage, notebooks.own, notebooks.shared]);

  if (entries.length === 0) return null;

  return (
    <OverviewSection title="Zuletzt">
      <OverviewGrid>
        {entries.map((e) => {
          if (e.kind === 'project') {
            return <ProjektCard key={e.key} projekt={e.item} />;
          }
          if (e.item.source === 'system') {
            return <SystemNotebookCard key={e.key} entry={e.item.entry} />;
          }
          return (
            <NotebookCard
              key={e.key}
              collection={e.item.collection}
              isOwn={e.item.source === 'own'}
            />
          );
        })}
      </OverviewGrid>
    </OverviewSection>
  );
}
