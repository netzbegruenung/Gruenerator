import { feedItemDisplayKind, type GroupFeedItem } from '@gruenerator/shared/groups';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { type ShareItemActions } from '../../../hooks/useShareItemActions';
import { spacing } from '../../../theme';
import { ChipGroup } from '../../common/ChipGroup';
import { areaItems, kindFilters } from '../contentFilter';
import { ProjectKnowledgeList } from '../ProjectKnowledgeList';

const ALL = 'alle';

interface ContentsTabProps {
  area: 'office' | 'studio';
  items: readonly GroupFeedItem[];
  onOpen: (item: GroupFeedItem) => void;
  shareActions: ShareItemActions | null;
  onDiscuss: ((item: GroupFeedItem) => void) | null;
}

/** Reiter „Office“ und „Studio“: die Einträge des Bereichs, nach Art filterbar. */
export function ContentsTab({ area, items, onOpen, shareActions, onDiscuss }: ContentsTabProps) {
  const inArea = useMemo(() => areaItems(items, area), [items, area]);
  const filters = useMemo(() => kindFilters(inArea), [inArea]);
  const [selected, setSelected] = useState<string>(ALL);
  // Verschwindet die gewählte Art, geht es zurück auf „Alle“.
  const active = filters.some((f) => f.kind === selected) ? selected : ALL;
  const shown = useMemo(
    () => (active === ALL ? inArea : inArea.filter((i) => feedItemDisplayKind(i) === active)),
    [inArea, active]
  );
  const options = useMemo(
    () => [{ id: ALL, label: 'Alle' }, ...filters.map((f) => ({ id: f.kind, label: f.label }))],
    [filters]
  );

  return (
    <View style={styles.padded}>
      {filters.length > 1 ? (
        <ChipGroup
          options={options}
          selected={active}
          onSelect={(value) => setSelected(Array.isArray(value) ? ALL : value)}
        />
      ) : null}
      <ProjectKnowledgeList
        title=""
        searchLabel={area === 'office' ? 'In Office suchen' : 'Im Studio suchen'}
        emptyText={area === 'office' ? 'Noch nichts in Office.' : 'Noch nichts im Studio.'}
        items={shown}
        showSearchable={false}
        onOpen={onOpen}
        shareActions={shareActions}
        onDiscuss={onDiscuss}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  padded: { paddingHorizontal: spacing.medium, gap: 14 },
});
