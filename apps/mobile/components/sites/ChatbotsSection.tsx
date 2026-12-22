import { useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { useChatbotList, useSetChatbotEnabled } from '../../hooks/useSites';
import { useTheme } from '../../hooks/useTheme';
import { useNoticeStore } from '../../stores/noticeStore';
import { spacing, typography } from '../../theme';
import { RowSwitch } from '../agentura/editor/EditorSubPage';
import { ListGroup, ListRow } from '../common/ListRow';

import { chatbotRowValue } from './chatbotRows';

/**
 * The person's Chatbots under her Websites: each one can be switched on or off here; a tap opens
 * its settings in the web editor (web viewer), where name, sources and look are set.
 */
export function ChatbotsSection() {
  const theme = useTheme();
  const router = useRouter();
  const list = useChatbotList();
  const setEnabled = useSetChatbotEnabled();

  // Not available to this person, still loading, or none yet: the section stays away.
  const chatbots = list.data?.chatbots ?? [];
  if (chatbots.length === 0) return null;

  return (
    <View style={styles.section}>
      <Text style={[styles.title, { color: theme.text }]} accessibilityRole="header">
        Chatbots
      </Text>
      <ListGroup>
        {chatbots.map((bot, index) => {
          const pending = setEnabled.isPending && setEnabled.variables?.id === bot.id;
          const enabled = pending ? setEnabled.variables.enabled : bot.enabled;
          return (
            <ListRow
              key={bot.id}
              icon="chatbubbles-outline"
              title={bot.name}
              value={chatbotRowValue({ ...bot, enabled })}
              valueLines={2}
              last={index === chatbots.length - 1}
              onPress={() =>
                router.push({
                  pathname: '/(fullscreen)/web-viewer',
                  params: {
                    path: `/sites/chatbots/${encodeURIComponent(bot.slug)}`,
                    title: bot.name,
                  },
                })
              }
              accessory={
                <RowSwitch
                  value={enabled}
                  label={`${bot.name} ${enabled ? 'ausschalten' : 'einschalten'}`}
                  onValueChange={(next) =>
                    setEnabled.mutate(
                      { id: bot.id, enabled: next },
                      { onError: (e) => useNoticeStore.getState().show('error', e.message) }
                    )
                  }
                />
              }
            />
          );
        })}
      </ListGroup>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.small },
  title: { ...typography.h4 },
});
