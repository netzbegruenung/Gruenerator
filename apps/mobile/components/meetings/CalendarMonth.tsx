import { formatPollDay } from '@gruenerator/shared/utils';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { Pressable, StyleSheet, Text, useColorScheme, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

import { useTheme } from '../../hooks/useTheme';
import { colors, spacing, typography } from '../../theme';

import { type ShownEntry } from './calendarChoice';
import { coversDay, monthOf, shiftMonth } from './monthDays';

const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
/** Numbers in fixed circles: above this they would be cut off. */
const MAX_FONT_SCALE = 1.4;
const SWIPE_DISTANCE = 40;

const countText = (count: number, isComplete: boolean): string | null => {
  if (count === 1) return '1 Eintrag';
  if (count > 1) return `${count} Einträge`;
  return isComplete ? 'keine Einträge' : null;
};

/** The month with a dot per entry; a swipe leads to the month before or after. */
export function CalendarMonth({
  weeks,
  month,
  today,
  selected,
  entries,
  isComplete,
  dateLocale,
  onSelect,
  onChoose,
}: {
  weeks: string[][];
  month: string;
  today: string;
  selected: string;
  entries: ShownEntry[];
  /** Everything is loaded, so a day without entries is empty. */
  isComplete: boolean;
  dateLocale: 'de-DE' | 'de-AT';
  onSelect: (day: string) => void;
  /** Opens the choice of calendars; without it there is only one. */
  onChoose?: () => void;
}) {
  const theme = useTheme();
  const isDark = useColorScheme() === 'dark';
  const title = new Intl.DateTimeFormat(dateLocale, {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  }).format(new Date(`${month}-01`));
  const step = (by: number) => onSelect(`${shiftMonth(month, by)}-01`);

  const swipe = Gesture.Pan()
    .runOnJS(true)
    // Scrolling the list up and down stays with the list.
    .activeOffsetX([-20, 20])
    .failOffsetY([-10, 10])
    .onEnd(({ translationX }) => {
      if (Math.abs(translationX) > SWIPE_DISTANCE) step(translationX < 0 ? 1 : -1);
    })
    .withTestId('calendar-month');

  return (
    <View>
      <View style={styles.bar}>
        {/* The screen reader's way to the other months: swipe up or down on the name. */}
        <View
          style={styles.title}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={title}
          accessibilityHint="Nach oben oder unten wischen wechselt den Monat"
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={({ nativeEvent }) =>
            step(nativeEvent.actionName === 'increment' ? 1 : -1)
          }
        >
          <Text style={[styles.titleText, { color: theme.text }]}>{title}</Text>
        </View>
        <View style={styles.actions}>
          <Pressable
            onPress={() => onSelect(today)}
            accessibilityRole="button"
            accessibilityLabel={`Heute, ${formatPollDay(today, dateLocale)}`}
            style={styles.today}
          >
            <View style={[styles.todayIcon, { borderColor: theme.text }]}>
              <Text
                maxFontSizeMultiplier={MAX_FONT_SCALE}
                style={[styles.todayNumber, { color: theme.text }]}
              >
                {Number(today.slice(8))}
              </Text>
            </View>
          </Pressable>
          {onChoose && (
            <Pressable
              onPress={onChoose}
              accessibilityRole="button"
              accessibilityLabel="Kalender auswählen"
              style={styles.today}
            >
              <Ionicons name="options-outline" size={24} color={theme.text} />
            </Pressable>
          )}
        </View>
      </View>
      <GestureDetector gesture={swipe}>
        <View collapsable={false}>
          {/* Each day names its weekday itself. */}
          <View
            style={styles.week}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            {WEEKDAYS.map((weekday) => (
              <Text
                key={weekday}
                maxFontSizeMultiplier={MAX_FONT_SCALE}
                style={[styles.weekday, { color: theme.textSecondary }]}
              >
                {weekday}
              </Text>
            ))}
          </View>
          {weeks.map((week) => (
            <View key={week[0]} style={styles.week}>
              {week.map((day) => {
                const own = entries.filter((entry) => coversDay(entry, day));
                const isSelected = day === selected;
                const isToday = day === today;
                const background = isSelected
                  ? isDark
                    ? colors.secondary[600]
                    : colors.primary[600]
                  : isToday
                    ? isDark
                      ? colors.primary[800]
                      : colors.primary[100]
                    : undefined;
                const color = isSelected
                  ? colors.white
                  : monthOf(day) !== month && !isToday
                    ? theme.textSecondary
                    : theme.text;
                return (
                  <Pressable
                    key={day}
                    onPress={() => onSelect(day)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected }}
                    accessibilityLabel={[
                      formatPollDay(day, dateLocale),
                      isToday ? 'heute' : null,
                      countText(own.length, isComplete),
                    ]
                      .filter(Boolean)
                      .join(', ')}
                    style={styles.day}
                  >
                    <View style={[styles.circle, { backgroundColor: background }]}>
                      <Text
                        maxFontSizeMultiplier={MAX_FONT_SCALE}
                        style={[styles.number, { color }]}
                      >
                        {Number(day.slice(8))}
                      </Text>
                    </View>
                    <View style={styles.dots}>
                      {own.slice(0, 3).map((entry) => (
                        <View
                          key={entry.id}
                          testID="calendar-dot"
                          style={[styles.dot, { backgroundColor: entry.color }]}
                        />
                      ))}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xsmall,
    paddingTop: spacing.small,
  },
  title: { flexShrink: 1, minHeight: 44, minWidth: 44, justifyContent: 'center' },
  titleText: { ...typography.bodyBold, fontSize: 18, lineHeight: 24 },
  actions: { flexDirection: 'row' },
  today: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  todayIcon: {
    width: 26,
    height: 26,
    borderWidth: 2,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  todayNumber: { ...typography.bodyBold, fontSize: 12, lineHeight: 15 },
  week: { flexDirection: 'row' },
  weekday: { ...typography.bodySmall, flex: 1, textAlign: 'center' },
  day: { flex: 1, height: 50, alignItems: 'center', justifyContent: 'center', gap: 2 },
  circle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  number: { ...typography.body, fontSize: 17, lineHeight: 22 },
  dots: { flexDirection: 'row', gap: 3, height: 6 },
  dot: { width: 6, height: 6, borderRadius: 3 },
});
