import { describeRecurrence, useRecurringTasks } from '@gruenerator/shared/grueneratoren';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useScheduledTasksEnabled } from '../../hooks/useScheduledTasksEnabled';
import { useTheme } from '../../hooks/useTheme';
import { BODY_FONT } from '../../theme';

import { ProjectCard } from './ProjectList';

const SHOWN = 3;

/**
 * „Wiederkehrend“ wie im Web (`ProjectTasksCard`): die wiederkehrenden Aufgaben der
 * Person in diesem Projekt — die Aufgabe gehört der Person, nicht dem Projekt,
 * andere Mitglieder sehen ihre eigenen. „Hinzufügen“ öffnet den Editor mit
 * vorgewähltem Projekt. Experimentell und standardmäßig aus
 * (`profiles.scheduled_tasks_enabled`, Web: Einstellungen → Experimentell).
 *
 * `archived`: ein archiviertes Projekt nimmt nichts Neues an, also keine neue
 * Aufgabe; seine Aufgaben ruhen (der Scheduler überspringt sie, #5951).
 */
export function ProjectTasksCard({ groupId, archived }: { groupId: string; archived: boolean }) {
  const router = useRouter();
  const theme = useTheme();
  const enabled = useScheduledTasksEnabled();
  const { data: tasks = [] } = useRecurringTasks(enabled);
  if (!enabled) return null;
  const own = tasks.filter((t) => t.groupId === groupId);

  return (
    <ProjectCard style={styles.card}>
      <View style={styles.head}>
        <Text style={[styles.title, { color: theme.text }]} accessibilityRole="header">
          Wiederkehrend
        </Text>
        {archived ? null : (
          <Pressable
            onPress={() =>
              router.push({
                pathname: '/(focused)/grueneratoren/aufgabe/neu',
                params: { projekt: groupId },
              })
            }
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Aufgabe hinzufügen"
            style={styles.add}
          >
            <Text style={[styles.addText, { color: theme.textSecondary }]}>Hinzufügen</Text>
          </Pressable>
        )}
      </View>
      {archived && own.length > 0 ? (
        <Text style={[styles.meta, { color: theme.textSecondary }]}>
          Pausiert, solange das Projekt archiviert ist.
        </Text>
      ) : null}
      {own.length === 0 ? (
        <Text style={[styles.note, { color: theme.textSecondary }]}>
          Lass den Grünerator regelmäßig etwas für dieses Projekt tun.
        </Text>
      ) : (
        <>
          {own.slice(0, SHOWN).map((task) => (
            <Pressable
              key={task.id}
              onPress={() =>
                router.push({
                  pathname: '/(focused)/grueneratoren/aufgabe/[id]',
                  params: { id: task.id },
                })
              }
              accessibilityRole="button"
              style={styles.row}
            >
              <Text style={[styles.rowTitle, { color: theme.text }]} numberOfLines={1}>
                {task.title}
              </Text>
              <Text style={[styles.meta, { color: theme.textSecondary }]} numberOfLines={1}>
                {describeRecurrence(task.recurrence)}
                {task.enabled && !archived ? '' : ' · pausiert'}
              </Text>
            </Pressable>
          ))}
          {own.length > SHOWN ? (
            <Pressable
              onPress={() => router.push('/(focused)/agents')}
              accessibilityRole="button"
              style={styles.row}
            >
              <Text style={[styles.meta, { color: theme.textSecondary }]}>
                Alle {own.length} Aufgaben
              </Text>
            </Pressable>
          ) : null}
        </>
      )}
    </ProjectCard>
  );
}

const styles = StyleSheet.create({
  card: { paddingHorizontal: 20, paddingVertical: 12, gap: 4 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  title: { flex: 1, fontFamily: BODY_FONT, fontSize: 17 },
  add: { justifyContent: 'center', minHeight: 44, paddingLeft: 4 },
  addText: { fontFamily: BODY_FONT, fontSize: 15 },
  note: { fontFamily: BODY_FONT, fontSize: 15, paddingVertical: 4 },
  row: { minHeight: 44, justifyContent: 'center', paddingVertical: 6 },
  rowTitle: { fontFamily: BODY_FONT, fontSize: 15 },
  meta: { fontFamily: BODY_FONT, fontSize: 12 },
});
