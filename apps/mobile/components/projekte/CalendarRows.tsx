import { type CalendarEntry } from '@gruenerator/contracts';
import { agendaDays, entryTimeLabel, formatPollDay } from '@gruenerator/shared/utils';
import { useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { BODY_FONT } from '../../theme';
import { actionUrlToRoute } from '../../utils/actionUrl';
import { SkeletonRows } from '../common/Skeleton';
import { sourceText } from '../meetings/CalendarEntryRow';
import { useCalendar } from '../meetings/useCalendar';

import { ProjectAreaRow, ProjectCard, ProjectListItem } from './ProjectList';
import { useProjectSurface } from './projectSurface';

const SHOWN = 3;

/** „Kalender“ als Karte: die nächsten Termine des Projekts. */
export function CalendarRows({ groupId, onOpen }: { groupId: string; onOpen: () => void }) {
  const router = useRouter();
  const surface = useProjectSurface();
  const { entries, from, notices, isPending, dateLocale } = useCalendar(groupId);
  const next = agendaDays(entries, from)
    .flatMap(({ day, entries: list }) => list.map((entry) => ({ day, entry })))
    .slice(0, SHOWN);
  const open = ({ path }: CalendarEntry) =>
    path === null ? onOpen() : router.push(actionUrlToRoute(path));

  return (
    <ProjectCard>
      <ProjectAreaRow icon="calendar-outline" title="Kalender" onPress={onOpen} />
      {notices.map((notice) => (
        <Text key={notice} style={[styles.line, { color: surface.muted }]}>
          {notice}
        </Text>
      ))}
      {isPending ? (
        <SkeletonRows count={1} leading={0} on="card" style={styles.line} />
      ) : next.length === 0 && notices.length === 0 ? (
        <Text style={[styles.line, { color: surface.muted }]}>
          Keine Termine in den nächsten sechs Wochen.
        </Text>
      ) : (
        next.map(({ day, entry }) => {
          const date = formatPollDay(day, dateLocale, 'short');
          const time = entryTimeLabel(entry);
          // Only the beginning fits beside the title.
          const when = entry.allDay ? date : `${date}, ${time.split('–')[0]}`;
          return (
            <ProjectListItem
              key={entry.id}
              onPress={() => open(entry)}
              accessibilityLabel={`${entry.title}, ${date}, ${time}, ${sourceText(entry.source).name}`}
            >
              <View style={styles.row}>
                <Text style={[styles.title, { color: surface.text }]} numberOfLines={1}>
                  {entry.title}
                </Text>
                <Text style={[styles.when, { color: surface.muted }]}>{when}</Text>
              </View>
            </ProjectListItem>
          );
        })
      )}
      <View style={styles.end} />
    </ProjectCard>
  );
}

const styles = StyleSheet.create({
  end: { height: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  title: { flex: 1, fontFamily: BODY_FONT, fontSize: 16 },
  when: { fontFamily: BODY_FONT, fontSize: 14 },
  line: { fontFamily: BODY_FONT, fontSize: 15, paddingHorizontal: 20, paddingVertical: 6 },
});
