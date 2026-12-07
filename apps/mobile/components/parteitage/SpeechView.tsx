import { type ConventionSpeechDetail } from '@gruenerator/contracts';
import { useSpeechDetail } from '@gruenerator/shared/parteitage';
import {
  SEAT_TYPE_LABEL,
  formatSpeechDuration,
  seatTypeOfPlace,
  speechDisplayPlace,
  speechKeywords,
  speechPersonName,
} from '@gruenerator/shared/utils';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { type VideoPlayer, VideoView, useVideoPlayer } from 'expo-video';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';

import { useTheme } from '../../hooks/useTheme';
import { apiMediaSource, useApiTokenState } from '../../services/apiMedia';
import { isVideoEditorSupported } from '../../services/videoEditorSupport';
import { BODY_FONT, HEADING_FONT_BOLD, borderRadius, colors, spacing } from '../../theme';
import { CONTENT_MAX_WIDTH } from '../../theme/layout';

import { EditMenu } from './EditMenu';
import { shareSpeechVideo } from './shareSpeech';
import { SpeechTranscript } from './SpeechTranscript';

function speechFacts(speech: ConventionSpeechDetail): string[] {
  const place = speechDisplayPlace(speech);
  return [
    place !== null ? `Platz ${place}, ${SEAT_TYPE_LABEL[seatTypeOfPlace(place)]}` : null,
    speech.dayLabel,
    `${formatSpeechDuration(speech.durationS)} Min.`,
  ].filter((part): part is string => part !== null);
}

/** Eine Rede: Video oben, darunter Angaben, Bearbeiten und das Transkript. */
export function SpeechView({ speechId }: { speechId: string }) {
  const theme = useTheme();
  const { data, isPending, isError } = useSpeechDetail(speechId);
  // Der Player bekommt seine Quelle einmal; deshalb erst, wenn der Token gelesen ist.
  const auth = useApiTokenState();

  if (isPending || !auth.loaded) {
    return (
      <View style={styles.center}>
        <ActivityIndicator accessibilityLabel="Rede wird geladen" />
      </View>
    );
  }
  if (isError || !data) {
    return (
      <View style={styles.center}>
        <Text style={[styles.meta, { color: theme.textSecondary }]}>
          Die Rede konnte nicht geladen werden.
        </Text>
      </View>
    );
  }
  return <SpeechBody speech={data} token={auth.token} />;
}

// Outside the component: the React Compiler refuses a component that writes to
// a value a hook returned (same pattern as `seekPlayer` in useSubtitleEditor).
function seekAndPlay(player: VideoPlayer, seconds: number) {
  player.currentTime = seconds;
  player.play();
}

function SpeechBody({ speech, token }: { speech: ConventionSpeechDetail; token: string | null }) {
  const theme = useTheme();
  const { height } = useWindowDimensions();
  const source = useMemo(
    () => apiMediaSource(speech.previewUrl ?? speech.reelUrl, token),
    [speech.previewUrl, speech.reelUrl, token]
  );
  const player = useVideoPlayer(source, (p) => {
    p.timeUpdateEventInterval = 0.5;
  });
  const [time, setTime] = useState(0);
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    const sub = player.addListener('timeUpdate', (e) => setTime(e.currentTime));
    return () => sub.remove();
  }, [player]);

  const seek = (seconds: number) => seekAndPlay(player, seconds);
  const share = () => {
    setSharing(true);
    shareSpeechVideo(speech, token)
      .catch(() => Alert.alert('Das Video konnte nicht geteilt werden.'))
      .finally(() => setSharing(false));
  };
  const keywords = speechKeywords(speech.analysis.signatur);

  return (
    <View style={styles.root}>
      <VideoView
        player={player}
        nativeControls
        contentFit="contain"
        allowsPictureInPicture={false}
        style={[styles.video, { height: height * 0.4 }]}
      />
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        <View style={styles.head}>
          <Text style={[styles.name, { color: theme.text }]} accessibilityRole="header">
            {speechPersonName(speech)}
          </Text>
          <Text style={[styles.meta, { color: theme.textSecondary }]}>{speech.kv}</Text>
        </View>
        <View style={styles.facts}>
          {speechFacts(speech).map((fact) => (
            <Text key={fact} style={[styles.fact, { color: theme.text }]}>
              {fact}
            </Text>
          ))}
        </View>
        {speech.deliveredBy ? (
          <Text style={[styles.meta, { color: theme.textSecondary }]}>
            Vorgetragen von {speech.deliveredBy}
          </Text>
        ) : null}
        <View style={styles.actions}>
          <EditMenu
            speechId={speech.id}
            editorSupported={isVideoEditorSupported(Platform.OS, Platform.Version)}
            currentTime={() => player.currentTime}
          />
          <Pressable
            onPress={share}
            disabled={sharing}
            accessibilityRole="button"
            accessibilityLabel="Video teilen"
            accessibilityState={{ busy: sharing }}
            style={({ pressed }) => [
              styles.iconButton,
              { borderColor: theme.border },
              (pressed || sharing) && styles.pressed,
            ]}
          >
            {sharing ? (
              <ActivityIndicator />
            ) : (
              <Ionicons name="share-outline" size={20} color={theme.text} />
            )}
          </Pressable>
        </View>
        {speech.topic || keywords.length > 0 ? (
          <View style={styles.chips} accessibilityLabel="Thema und prägende Wörter">
            {speech.topic ? <Text style={[styles.chip, styles.topic]}>{speech.topic}</Text> : null}
            {keywords.map((word) => (
              <Text
                key={word}
                style={[styles.chip, { color: theme.textSecondary, borderColor: theme.border }]}
              >
                {word}
              </Text>
            ))}
          </View>
        ) : null}
        <SpeechTranscript
          words={speech.words}
          transcript={speech.transcript}
          currentTime={time}
          onSeek={seek}
        />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.large },
  video: { width: '100%', backgroundColor: colors.black },
  content: {
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
    padding: spacing.medium,
    paddingBottom: spacing.xxlarge,
    gap: spacing.small,
  },
  head: { gap: 2 },
  name: { fontFamily: HEADING_FONT_BOLD, fontSize: 22 },
  meta: { fontFamily: BODY_FONT, fontSize: 15 },
  facts: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.medium },
  fact: { fontFamily: BODY_FONT, fontSize: 15, fontVariant: ['tabular-nums'] },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.xsmall },
  iconButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: borderRadius.medium,
    borderWidth: 1,
  },
  pressed: { opacity: 0.6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    fontFamily: BODY_FONT,
    fontSize: 13,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: borderRadius.pill,
    borderWidth: 1,
    overflow: 'hidden',
  },
  topic: {
    backgroundColor: colors.primary[100],
    borderColor: colors.primary[100],
    color: colors.primary[800],
    fontWeight: '600',
  },
});
