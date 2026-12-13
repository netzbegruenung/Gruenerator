import { type SiteSummary, type SupportedLocale } from '@gruenerator/contracts';
import { siteTilePreview } from '@gruenerator/sites-design/model';
import { Image } from 'expo-image';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { resolveWebUrl } from '../../services/webOrigin';
import { HEADING_FONT_BOLD } from '../../theme';

/** Card sizes for the overview; `large` for the full-width header of the detail screen. */
const SIZES = {
  card: { hero: 13, tagline: 8, portrait: 34, initials: 12, header: 6 },
  large: { hero: 20, tagline: 11, portrait: 56, initials: 18, header: 8 },
} as const;

/**
 * The home page in miniature, as web's `SiteTile` draws it: header, the shown blocks in their
 * colours, the hero with its text and portrait. What it shows is `siteTilePreview`'s call.
 * Decorative: the card's own title carries the label.
 */
export function SiteThumbnail({
  site,
  locale,
  large = false,
  style,
}: {
  site: Pick<SiteSummary, 'site_title' | 'profile_image' | 'theme' | 'preview'>;
  locale: SupportedLocale;
  large?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const size = SIZES[large ? 'large' : 'card'];
  const { header, bands, heroText, tagline, portrait } = siteTilePreview(site, locale);
  return (
    <View
      style={[styles.plate, style]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={[styles.header, { backgroundColor: header.colour }]}>
        <Text
          numberOfLines={1}
          style={[styles.headerTitle, { color: header.heading, fontSize: size.header }]}
        >
          {site.site_title}
        </Text>
        <View style={[styles.navDot, { backgroundColor: header.action }]} />
      </View>
      {bands.map((band) => {
        const photo = band.photo ? resolveWebUrl(band.photo) : null;
        const backdrop = photo ? (
          <>
            <Image source={{ uri: photo }} style={StyleSheet.absoluteFill} contentFit="cover" />
            <View
              style={[StyleSheet.absoluteFill, { backgroundColor: band.colour, opacity: 0.7 }]}
            />
          </>
        ) : null;
        if (!band.hero) {
          return (
            <View key={band.key} style={[styles.band, { backgroundColor: band.colour }]}>
              {backdrop}
            </View>
          );
        }
        return (
          <View key={band.key} style={[styles.hero, { backgroundColor: band.colour }]}>
            {backdrop}
            <View style={styles.heroText}>
              <Text
                numberOfLines={2}
                style={[
                  styles.heroTitle,
                  { color: band.heading, fontSize: size.hero, lineHeight: size.hero * 1.1 },
                ]}
              >
                {heroText}
              </Text>
              {tagline !== null ? (
                <Text
                  numberOfLines={1}
                  style={[styles.tagline, { color: band.heading, fontSize: size.tagline }]}
                >
                  {tagline}
                </Text>
              ) : null}
              <View style={[styles.button, { backgroundColor: band.action }]} />
            </View>
            {portrait?.kind === 'photo' ? (
              <Image
                source={{ uri: resolveWebUrl(portrait.url) }}
                style={[styles.portrait, { width: size.portrait, height: size.portrait }]}
                contentFit="cover"
                cachePolicy="memory-disk"
              />
            ) : portrait?.kind === 'initials' ? (
              <View
                style={[
                  styles.portrait,
                  styles.initials,
                  { width: size.portrait, height: size.portrait, backgroundColor: band.action },
                ]}
              >
                <Text
                  style={[styles.initialsText, { color: band.actionInk, fontSize: size.initials }]}
                >
                  {portrait.text}
                </Text>
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  plate: { overflow: 'hidden', flexDirection: 'column' },
  header: {
    flex: 1.2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: '8%',
    gap: 6,
  },
  headerTitle: { flexShrink: 1, fontFamily: HEADING_FONT_BOLD },
  navDot: { width: 12, height: 3, borderRadius: 2 },
  band: { flex: 1, overflow: 'hidden' },
  hero: {
    flex: 5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: '8%',
    gap: 8,
    overflow: 'hidden',
  },
  heroText: { flexShrink: 1, gap: 3 },
  heroTitle: { fontFamily: HEADING_FONT_BOLD },
  tagline: { fontFamily: HEADING_FONT_BOLD },
  button: { width: 36, height: 8, borderRadius: 4, marginTop: 2 },
  portrait: { borderRadius: 999, borderWidth: 2, borderColor: '#ffffff' },
  initials: { alignItems: 'center', justifyContent: 'center', borderWidth: 0 },
  initialsText: { fontFamily: HEADING_FONT_BOLD },
});
