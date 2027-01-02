import { type FriendLvPostsResponse, type MonitorLocale } from '@gruenerator/contracts';
import { shortDay } from '@gruenerator/shared/agents';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { Image } from 'expo-image';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '../../hooks/useTheme';
import { CHAT_API_BASE_URL } from '../../services/chatApiUrl';
import { BODY_FONT } from '../../theme';

const WIDTH = 200;
const GAP = 14;
const EDGE = 18;

type Post = FriendLvPostsResponse['posts'][number];

/** The sharepic is the point, the text stands small below it. */
function PostTile({ post, locale }: { post: Post; locale: MonitorLocale }) {
  const theme = useTheme();
  const [broken, setBroken] = useState(false);
  const meta = [
    post.landesverband,
    post.publishedAt && shortDay(post.publishedAt.slice(0, 10), locale),
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <Pressable
      onPress={() => void WebBrowser.openBrowserAsync(post.url)}
      accessibilityRole="link"
      accessibilityLabel={[post.caption, meta].filter(Boolean).join(', ')}
      accessibilityHint="Öffnet den Post auf Instagram"
      style={({ pressed }) => [styles.tile, pressed && styles.pressed]}
    >
      <View style={[styles.picture, { backgroundColor: theme.surface }]}>
        {post.imagePath && !broken ? (
          // Covers of videos are taller than 4:5; their headline is at the top.
          <Image
            source={{ uri: `${CHAT_API_BASE_URL}${post.imagePath}` }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            contentPosition="top"
            accessible={false}
            onError={() => setBroken(true)}
          />
        ) : (
          <Ionicons name="image-outline" size={28} color={theme.textSecondary} />
        )}
      </View>
      {post.caption ? (
        <Text style={[styles.caption, { color: theme.text }]} numberOfLines={2}>
          {post.caption}
        </Text>
      ) : null}
      <Text style={[styles.meta, { color: theme.textSecondary }]}>{meta}</Text>
    </Pressable>
  );
}

/** The newest Instagram post of every Landesverband, side by side. */
export function FriendLvPosts({
  posts,
  locale,
}: {
  posts: FriendLvPostsResponse['posts'];
  locale: MonitorLocale;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      snapToInterval={WIDTH + GAP}
      decelerationRate="fast"
      style={styles.strip}
      contentContainerStyle={styles.content}
    >
      {posts.map((post) => (
        <PostTile key={post.id} post={post} locale={locale} />
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  // Runs to the edges of the card.
  strip: { marginHorizontal: -EDGE },
  content: { paddingHorizontal: EDGE, gap: GAP },
  tile: { width: WIDTH },
  pressed: { opacity: 0.6 },
  picture: {
    // 4:5, as numbers: `aspectRatio` came out narrower than the tile in the strip.
    width: WIDTH,
    height: WIDTH * 1.25,
    borderRadius: 12,
    borderCurve: 'continuous',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 9,
  },
  caption: { fontFamily: BODY_FONT, fontSize: 16, lineHeight: 21 },
  meta: { fontFamily: BODY_FONT, fontSize: 14, lineHeight: 19 },
});
