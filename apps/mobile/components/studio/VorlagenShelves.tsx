import { type MarketplaceItemOf, type SharepicVorlage } from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { useCanvaVorlagen } from '@gruenerator/shared/marketplace';
import { groupHasForm, PRINT_PRODUCTS, VORLAGEN_GROUPS } from '@gruenerator/shared/studio';
import { useQuery } from '@tanstack/react-query';
import { Image, type ImageSource } from 'expo-image';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useColorScheme } from 'react-native';

import { usePrintVorlagen, useSharepicVorlagen } from '../../hooks/useSharepicVorlagen';
import { useTheme } from '../../hooks/useTheme';
import { vorlageImageUri } from '../../services/vorlagen';
import { borderRadius, spacing, typography } from '../../theme';
import { getToolTheme } from '../../theme/toolTheme';
import { routeWithParams, type ModalRouteParams } from '../../types/routes';
import { marketplaceRoute } from '../marketplace/marketplaceTarget';
import { SharepicVorlageSheet } from '../vorlagen/SharepicVorlageSheet';
import {
  printVorlageThumbSource,
  vorlageAspectRatio,
  vorlageThumbSource,
} from '../vorlagen/vorlageThumb';

/** The pastel fields of the tool tiles, taken in turn — web does the same with its own. */
const TINTS = [
  'docs',
  'reel',
  'vorlagen',
  'projekte',
  'sticker',
  'wissen',
  'videoeditor',
  'agents',
];

const ROW_LIMIT = 10;
const ROW_HEIGHT = 200;

interface Category {
  key: string;
  label: string;
  params: ModalRouteParams['/(focused)/vorlagen'];
  thumb: ImageSource;
}

/**
 * „Vorlagen durchsuchen": one tile per kind of Vorlage this country's catalogue
 * holds, showing one of them; it opens the Vorlagen screen narrowed to that
 * kind (`?form=` / `?cat=print&druck=`, the same links web uses).
 */
export function VorlagenCategories({ token }: { token: string | null }) {
  const theme = useTheme();
  const isDark = useColorScheme() === 'dark';
  const router = useRouter();
  const sharepics = useSharepicVorlagen().data ?? [];
  const prints = usePrintVorlagen().data ?? [];

  if (!token) return null;

  const categories: Category[] = [
    ...VORLAGEN_GROUPS.flatMap((group) => {
      const first = sharepics.find((v) => groupHasForm(group, v.form));
      return first
        ? [
            {
              key: group.id,
              label: group.label,
              params: { form: group.id },
              thumb: vorlageThumbSource(first.id, 1, token, first.thumbVersion),
            },
          ]
        : [];
    }),
    ...PRINT_PRODUCTS.flatMap((product) => {
      const first = prints.find((v) => product.formats.test(v.spec.format));
      return first
        ? [
            {
              key: product.id,
              label: product.label,
              params: { cat: 'print', druck: product.id },
              thumb: printVorlageThumbSource(first.id, token, first.thumbVersion),
            },
          ]
        : [];
    }),
  ];

  if (categories.length === 0) return null;

  return (
    <View style={styles.section}>
      <Text style={[styles.heading, { color: theme.text }]}>Vorlagen durchsuchen</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
      >
        {categories.map((category, index) => {
          const tone = getToolTheme(TINTS[index % TINTS.length] ?? 'vorlagen', isDark);
          return (
            <Pressable
              key={category.key}
              onPress={() => router.push(routeWithParams('/(focused)/vorlagen', category.params))}
              accessibilityRole="button"
              accessibilityLabel={category.label}
              style={({ pressed }) => [
                styles.category,
                { backgroundColor: tone.tile },
                pressed && styles.pressed,
              ]}
            >
              <Text style={[styles.categoryLabel, { color: tone.title }]} numberOfLines={2}>
                {category.label}
              </Text>
              <Image
                source={category.thumb}
                style={styles.categoryThumb}
                contentFit="cover"
                cachePolicy="memory-disk"
                accessible={false}
              />
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

/**
 * „Beliebte Vorlagen": the country's most liked Grünerator-Vorlagen in one row,
 * plain previews; a tap opens the same sheet as on the Vorlagen screen.
 */
export function PopularVorlagenRow({ token }: { token: string | null }) {
  const theme = useTheme();
  const router = useRouter();
  const [open, setOpen] = useState<SharepicVorlage | null>(null);
  const { data } = useQuery({
    queryKey: ['vorlagen-popular', ROW_LIMIT],
    staleTime: 60_000,
    queryFn: async () => {
      const res = await getContractsClient().templateInteractions.listPopularVorlagen({
        query: { limit: ROW_LIMIT },
      });
      if (res.status !== 200) throw new Error('Beliebte Vorlagen konnten nicht geladen werden.');
      return res.body.items;
    },
  });
  const popular = data ?? [];

  if (!token || popular.length === 0) return null;

  return (
    <View style={styles.section}>
      <View style={styles.headingRow}>
        <Text style={[styles.title, { color: theme.text }]}>Beliebte Vorlagen</Text>
        <Pressable
          onPress={() => router.push('/(focused)/vorlagen')}
          hitSlop={8}
          accessibilityRole="link"
        >
          <Text style={[styles.more, { color: theme.text }]}>Alle anzeigen</Text>
        </Pressable>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
      >
        {popular.map(({ vorlage }) => (
          <Pressable
            key={vorlage.id}
            onPress={() => setOpen(vorlage)}
            accessibilityRole="button"
            accessibilityLabel={vorlage.titel}
            style={({ pressed }) => [
              styles.card,
              { borderColor: theme.border },
              pressed && styles.pressed,
            ]}
          >
            <Image
              source={vorlageThumbSource(vorlage.id, 1, token, vorlage.thumbVersion)}
              style={{
                height: ROW_HEIGHT,
                width: Math.round(ROW_HEIGHT * vorlageAspectRatio(vorlage)),
              }}
              contentFit="cover"
              cachePolicy="memory-disk"
              accessible={false}
            />
          </Pressable>
        ))}
      </ScrollView>
      <SharepicVorlageSheet vorlage={open} token={token} onClose={() => setOpen(null)} />
    </View>
  );
}

/**
 * „Oder lieber mit Canva?": the most liked Marktplatz-Vorlagen that open in
 * Canva. A card opens the item in the Marktplatz, „Alle anzeigen" its Canva
 * collection, as on web.
 */
export function CanvaVorlagenRow() {
  const theme = useTheme();
  const router = useRouter();
  const { data } = useCanvaVorlagen(ROW_LIMIT, 'mobile');
  const items = data ?? [];

  if (items.length === 0) return null;

  return (
    <View style={styles.section}>
      <View style={styles.headingRow}>
        <Text style={[styles.title, { color: theme.text }]}>Oder lieber mit Canva?</Text>
        <Pressable
          onPress={() => router.push(marketplaceRoute({ collection: 'canva' }))}
          hitSlop={8}
          accessibilityRole="link"
        >
          <Text style={[styles.more, { color: theme.text }]}>Alle anzeigen</Text>
        </Pressable>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
      >
        {items.map((item) => (
          <CanvaCard
            key={item.ref}
            item={item}
            onPress={() =>
              router.push(marketplaceRoute({ item: { kind: 'template', ref: item.ref } }))
            }
          />
        ))}
      </ScrollView>
    </View>
  );
}

function CanvaCard({
  item,
  onPress,
}: {
  item: MarketplaceItemOf<'template'>;
  onPress: () => void;
}) {
  const theme = useTheme();
  // The API sends no dimensions; the picture tells its own once it has loaded.
  const [aspectRatio, setAspectRatio] = useState(4 / 5);
  const [broken, setBroken] = useState(false);
  const uri = vorlageImageUri({ url: item.thumbnailUrl, thumbUrl: item.template.thumbUrl }, 800);

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={item.title}
      style={({ pressed }) => [
        styles.card,
        { borderColor: theme.border },
        pressed && styles.pressed,
      ]}
    >
      {uri && !broken ? (
        <Image
          source={{ uri }}
          style={{ height: ROW_HEIGHT, width: Math.round(ROW_HEIGHT * aspectRatio) }}
          contentFit="cover"
          cachePolicy="memory-disk"
          onLoad={({ source }) => {
            if (source.width > 0 && source.height > 0) setAspectRatio(source.width / source.height);
          }}
          onError={() => setBroken(true)}
          accessible={false}
        />
      ) : (
        <View style={[styles.poster, { backgroundColor: theme.surface }]}>
          <Text style={[styles.posterText, { color: theme.text }]} numberOfLines={5}>
            {item.title}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: spacing.small,
  },
  headingRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.medium,
  },
  title: {
    ...typography.h4,
  },
  heading: {
    ...typography.h4,
    paddingHorizontal: spacing.medium,
  },
  more: {
    ...typography.label,
    textDecorationLine: 'underline',
  },
  row: {
    gap: spacing.small,
    paddingHorizontal: spacing.medium,
  },
  pressed: {
    opacity: 0.75,
  },
  category: {
    width: 220,
    height: 88,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.small,
    paddingLeft: spacing.medium,
    borderRadius: borderRadius.xlarge,
    overflow: 'hidden',
  },
  categoryLabel: {
    ...typography.bodyBold,
    flexShrink: 1,
  },
  categoryThumb: {
    width: 72,
    height: 88,
  },
  poster: {
    width: 160,
    height: ROW_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.medium,
  },
  posterText: {
    ...typography.label,
    textAlign: 'center',
  },
  card: {
    borderRadius: borderRadius.large,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
});
