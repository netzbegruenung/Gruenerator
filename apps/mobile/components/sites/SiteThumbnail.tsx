import { type SiteSummary, type SupportedLocale } from '@gruenerator/contracts';
import { siteTileCover } from '@gruenerator/sites-design/model';
import { Image } from 'expo-image';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { resolveWebUrl } from '../../services/webOrigin';

/**
 * The image of the site's page head, cropped to the card, on a quiet ground that also stands alone
 * without one — as web's `SiteTile` draws it; what it shows is `siteTileCover`'s call.
 * Decorative: the card's own title carries the label.
 */
export function SiteThumbnail({
  site,
  locale,
  style,
}: {
  site: Pick<SiteSummary, 'profile_image' | 'preview'>;
  locale: SupportedLocale;
  style?: StyleProp<ViewStyle>;
}) {
  const { photo, ground } = siteTileCover(site, locale);
  return (
    <View
      style={[styles.plate, { backgroundColor: ground }, style]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {photo ? (
        <Image
          source={{ uri: resolveWebUrl(photo) }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          contentPosition={{ left: '50%', top: '30%' }}
          cachePolicy="memory-disk"
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  plate: { overflow: 'hidden' },
});
