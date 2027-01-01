import { type GroupTaskBoardResponse } from '@gruenerator/contracts';
import { dueLabel, localDay, MOBILE_TASKS_SHOWN } from '@gruenerator/shared/groups';
import { StyleSheet, Text, useColorScheme, View } from 'react-native';

import { BODY_FONT, colors } from '../../theme';

import { ProjectAreaRow, ProjectCard, ProjectListItem } from './ProjectList';
import { useProjectSurface } from './projectSurface';

/** „Aufgaben“ als Karte: erste Zeile das Board, darunter die fälligsten offenen Karten. */
export function TaskRows({
  board,
  onOpen,
}: {
  board: Pick<GroupTaskBoardResponse, 'tasks' | 'openCount'>;
  /** Öffnet eine Karte im Board; null: das ganze Board. */
  onOpen: (cardId: string | null) => void;
}) {
  const surface = useProjectSurface();
  const late = useColorScheme() === 'dark' ? colors.error[400] : colors.error[700];
  const tasks = board.tasks.slice(0, MOBILE_TASKS_SHOWN);
  const more = board.openCount > tasks.length || tasks.length === 0;
  const today = localDay(new Date());
  const last = tasks.length === 0 ? 'Nichts offen' : `Alle ${board.openCount} im Board`;
  return (
    <ProjectCard>
      <ProjectAreaRow icon="checkbox-outline" title="Aufgaben" onPress={() => onOpen(null)} />
      {tasks.map((task) => {
        const due = task.dueDate ? dueLabel(task.dueDate, today) : null;
        return (
          <ProjectListItem
            key={task.cardId}
            onPress={() => onOpen(task.cardId)}
            accessibilityLabel={due ? `${task.title}, ${due.text}` : task.title}
          >
            <View style={styles.row}>
              <Text style={[styles.title, { color: surface.text }]} numberOfLines={1}>
                {task.title}
              </Text>
              {due ? (
                <Text style={[styles.due, { color: due.late ? late : surface.muted }]}>
                  {due.text}
                </Text>
              ) : null}
            </View>
          </ProjectListItem>
        );
      })}
      {more ? (
        <ProjectListItem onPress={() => onOpen(null)} accessibilityLabel={last}>
          <View style={styles.row}>
            <Text style={[styles.due, { color: surface.muted }]}>{last}</Text>
          </View>
        </ProjectListItem>
      ) : null}
      <View style={styles.end} />
    </ProjectCard>
  );
}

const styles = StyleSheet.create({
  end: { height: 10 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 44,
  },
  title: { flex: 1, fontFamily: BODY_FONT, fontSize: 16 },
  due: { fontFamily: BODY_FONT, fontSize: 14 },
});
