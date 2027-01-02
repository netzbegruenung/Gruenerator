import {
  type AssistenzFriendSettingsResponse,
  type FriendLatestResponse,
  type MonitorLocale,
} from '@gruenerator/contracts';
import { friendWaitingText, shortDay } from '@gruenerator/shared/agents';
import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '../../hooks/useTheme';
import { BODY_FONT } from '../../theme';
import { actionUrlToRoute } from '../../utils/actionUrl';

interface DayProps {
  data: FriendLatestResponse;
  settings: AssistenzFriendSettingsResponse;
  /** Today in Berlin, `YYYY-MM-DD`. */
  day: string;
}

/** One line on what the day holds: „Auf deinen Boards: 3, Termine: 2“. */
export function dayTeaser({ data, settings, day }: DayProps): string {
  const { latest } = data;
  if (latest?.day !== day) return friendWaitingText(data, settings, day);
  if (!latest.briefing) return 'Steht im Chat';
  const { sections, intro } = latest.briefing;
  const counts = sections.filter((s) => s.items.length > 0);
  return counts.map((s) => `${s.title}: ${s.items.length}`).join(', ') || intro;
}

/** „Groalas Übersicht“: today's briefing, or why there is none yet. */
export function FriendDay({ data, settings, day, locale }: DayProps & { locale: MonitorLocale }) {
  const { latest } = data;
  const theme = useTheme();
  const router = useRouter();
  const text = [styles.text, { color: theme.text }];
  const muted = [styles.small, { color: theme.textSecondary }];

  if (latest?.day !== day) {
    return (
      <View style={styles.items}>
        <Text style={text}>{friendWaitingText(data, settings, day)}</Text>
        {latest && (
          <Text style={muted}>
            {`Das Briefing vom ${shortDay(latest.day, locale)} steht noch im Chat.`}
          </Text>
        )}
      </View>
    );
  }
  if (!latest.briefing) return <Text style={text}>Dein Briefing für heute steht im Chat.</Text>;

  const { sections, intro, recap } = latest.briefing;
  const openUrl = (url: string) => {
    if (/^https?:/.test(url)) void WebBrowser.openBrowserAsync(url);
    else router.push(actionUrlToRoute(url));
  };

  return (
    <View style={styles.sections}>
      {sections.length === 0 && <Text style={text}>{intro}</Text>}
      {sections.map((section) => (
        <View key={section.title} style={styles.items}>
          <Text style={[text, styles.heading]} accessibilityRole="header">
            {section.title}
          </Text>
          {section.items.map(({ title, detail, url }) => (
            <Pressable
              key={`${title}-${detail ?? ''}-${url ?? ''}`}
              disabled={!url}
              onPress={() => url && openUrl(url)}
              accessibilityRole={url ? 'link' : 'text'}
              style={({ pressed }) => pressed && styles.pressed}
            >
              <Text style={text}>{title}</Text>
              {detail && <Text style={muted}>{detail}</Text>}
            </Pressable>
          ))}
          {section.note && <Text style={muted}>{section.note}</Text>}
        </View>
      ))}
      {recap && <Text style={text}>{recap}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  sections: { gap: 22 },
  items: { gap: 12 },
  text: { fontFamily: BODY_FONT, fontSize: 16, lineHeight: 22 },
  heading: { fontWeight: '700' },
  small: { fontFamily: BODY_FONT, fontSize: 14, lineHeight: 19 },
  pressed: { opacity: 0.6 },
});
