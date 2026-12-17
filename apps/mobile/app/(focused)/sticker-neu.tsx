import { useAuth } from '@gruenerator/shared/hooks';

import { StickerCreatorScreen } from '../../components/studio-assets/creator/StickerCreatorScreen';

export default function StickerCreatorRoute() {
  const { user } = useAuth();
  return <StickerCreatorScreen locale={user?.locale === 'de-AT' ? 'de-AT' : 'de-DE'} />;
}
