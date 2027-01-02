import { type MarketplaceItem } from '@gruenerator/contracts';
import { type useRouter } from 'expo-router';
import { Alert, Linking } from 'react-native';

import { marketplaceOpenTarget } from './marketplaceTarget';

/** A tap on a Vorlage: its page in the web viewer, or its own URL (Canva …). */
export function openMarketplaceItem(
  router: ReturnType<typeof useRouter>,
  item: MarketplaceItem
): void {
  const target = marketplaceOpenTarget(item);
  if (target.type === 'route') router.push(target.href);
  else if (target.type === 'url')
    Linking.openURL(target.url).catch(() =>
      Alert.alert('Fehler', 'Die URL konnte nicht geöffnet werden.')
    );
  else if (item.kind === 'template')
    Alert.alert('Keine URL', 'Diese Vorlage hat keine verknüpfte URL.');
}
