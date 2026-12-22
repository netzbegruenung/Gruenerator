import { type UserMemory } from '@gruenerator/contracts';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { useProjectMemories } from '../../../hooks/useProjectMemories';
import { useNoticeStore } from '../../../stores/noticeStore';
import { BODY_FONT } from '../../../theme';
import { SkeletonRows } from '../../common';
import { ProjectListItem } from '../ProjectList';
import { useProjectSurface } from '../projectSurface';

/** Das Projekt-Gedächtnis der Person: lesen, tippen zum Löschen. */
export function MemoryArea({ groupId }: { groupId: string }) {
  const surface = useProjectSurface();
  const { list, remove } = useProjectMemories(groupId);

  const confirmRemove = (memory: UserMemory) =>
    Alert.alert('Erinnerung löschen?', memory.text, [
      { text: 'Abbrechen', style: 'cancel' },
      {
        text: 'Löschen',
        style: 'destructive',
        onPress: () =>
          remove.mutate(memory.id, {
            onError: (e) => useNoticeStore.getState().show('error', e.message),
          }),
      },
    ]);

  if (list.isPending) return <SkeletonRows count={2} leading={0} />;
  const memories = list.data ?? [];
  return (
    <View style={styles.area}>
      <Text style={[styles.hint, { color: surface.muted }]}>
        {list.isError
          ? 'Die Erinnerungen konnten nicht geladen werden.'
          : 'Was sich der Grünerator für dich nur in diesem Projekt merkt. Andere Mitglieder sehen das nicht. Du kannst auch im Chat „Merk dir …“ schreiben.'}
      </Text>
      <View>
        {memories.map((memory, i) => (
          <ProjectListItem
            key={memory.id}
            index={i}
            count={memories.length}
            onPress={() => confirmRemove(memory)}
            accessibilityLabel={`${memory.text}. Tippen zum Löschen.`}
          >
            <Text style={[styles.text, { color: surface.text }]}>{memory.text}</Text>
          </ProjectListItem>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  area: { gap: 16 },
  hint: { fontFamily: BODY_FONT, fontSize: 15, lineHeight: 21 },
  text: { fontFamily: BODY_FONT, fontSize: 16, lineHeight: 22, paddingVertical: 8 },
});
