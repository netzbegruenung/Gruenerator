import { useConvention } from '@gruenerator/shared/parteitage';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';

import { ParteitagGrid } from '../../../../components/parteitage/ParteitagGrid';
import { goBackOr } from '../../../../utils/navigation';

/** Die Reden eines Parteitags nach Tagen. */
export default function ParteitagScreen() {
  const { slug = '' } = useLocalSearchParams<{ slug: string }>();
  const router = useRouter();
  const { data } = useConvention(slug);
  const title = data && !data.locked ? data.convention.shortTitle : 'Parteitag';

  return (
    <>
      <Stack.Screen options={{ title }} />
      <ParteitagGrid
        slug={slug}
        onOpenSpeech={(speechId) =>
          router.push({
            pathname: '/(focused)/parteitage/[slug]/rede/[speechId]',
            params: { slug, speechId },
          })
        }
        onLeave={() => goBackOr('/(focused)/parteitage')}
      />
    </>
  );
}
