import { useDebouncedSearch } from '@gruenerator/shared/studio-assets';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useQueryClient } from '@tanstack/react-query';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { MEDIATHEK_QUERY_KEY } from '../../hooks/useMediathek';
import { useTheme } from '../../hooks/useTheme';
import { colors, spacing, typography } from '../../theme';
import { GRID_MAX_WIDTH } from '../../theme/layout';
import { StudioAssetSearchField } from '../studio-assets/StudioAssetParts';
import { useShareToken } from '../studio-assets/useShareToken';

import { FormatStrip } from './FormatStrip';
import { LibrarySection } from './LibrarySection';
import { PopularVorlagenRow, VorlagenCategories } from './VorlagenShelves';

/**
 * Web's `/studio` on the phone: start a design by format, „Deine Inhalte" with
 * its filters, then the Vorlagen. While searching only the own content shows,
 * as on web.
 */
export function StudioScreen() {
  const theme = useTheme();
  const router = useRouter();
  const queryClient = useQueryClient();
  const token = useShareToken();
  const [searchInput, setSearchInput] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const search = useDebouncedSearch(searchInput);

  // A design made in the web viewer (format strip, a Vorlage) or edited there is
  // new or changed when the person comes back; web's list refreshes on its own
  // because it never leaves the page. The first focus is the mount, which loads anyway.
  const focusedBefore = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (focusedBefore.current) {
        void queryClient.invalidateQueries({ queryKey: MEDIATHEK_QUERY_KEY });
      }
      focusedBefore.current = true;
    }, [queryClient])
  );

  const refresh = () => {
    setRefreshing(true);
    void Promise.all([
      queryClient.invalidateQueries({ queryKey: ['content'] }),
      queryClient.invalidateQueries({ queryKey: ['vorlagen-popular'] }),
    ]).finally(() => setRefreshing(false));
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Pressable
              onPress={() => router.push('/(focused)/sticker')}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Sticker & Hintergründe"
              style={styles.headerButton}
            >
              <Ionicons name="happy-outline" size={22} color={theme.text} />
            </Pressable>
          ),
        }}
      />
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            tintColor={colors.primary[600]}
          />
        }
      >
        <View style={styles.intro}>
          <Text style={[styles.heading, { color: theme.text }]} accessibilityRole="header">
            Was gestaltest du heute?
          </Text>
          <View style={styles.searchRow}>
            <StudioAssetSearchField
              value={searchInput}
              onChange={setSearchInput}
              placeholder="Deine Inhalte durchsuchen"
            />
          </View>
        </View>

        {search ? null : <FormatStrip />}
        <LibrarySection search={search} />
        {search ? null : (
          <>
            <VorlagenCategories token={token} />
            <PopularVorlagenRow token={token} />
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  headerButton: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  content: {
    width: '100%',
    maxWidth: GRID_MAX_WIDTH,
    alignSelf: 'center',
    paddingTop: spacing.small,
    paddingBottom: spacing.xxlarge,
    gap: spacing.large,
  },
  intro: {
    gap: spacing.small,
    paddingHorizontal: spacing.medium,
  },
  heading: { ...typography.h3 },
  searchRow: { flexDirection: 'row' },
});
