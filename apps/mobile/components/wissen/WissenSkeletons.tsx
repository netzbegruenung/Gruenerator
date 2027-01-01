import { StyleSheet, View } from 'react-native';

import { useDashboardColors } from '../../theme';
import { SkeletonBar, SkeletonGroup } from '../common/Skeleton';

import { CARD_GAP } from './WissenLayout';

// Ladezustände des Wissen-Screens: Platzhalter in der Form des späteren Inhalts, damit
// beim Eintreffen nichts springt. Die Balken kommen aus `components/common/Skeleton.tsx`
// (Pulse, „Bewegung reduzieren“, Screenreader überspringen sie), nur in der Farbe des Dashboards.

function Bone({
  width,
  height,
  radius = 6,
}: {
  width: number | `${number}%`;
  height: number;
  radius?: number;
}) {
  const c = useDashboardColors();
  return (
    <SkeletonBar
      width={width}
      height={height}
      radius={radius}
      style={{ backgroundColor: c.skeleton }}
    />
  );
}

export function SliderSkeleton() {
  return (
    <SkeletonGroup style={styles.slider}>
      <Bone width={192} height={14} />
      <Bone width="92%" height={24} />
      <Bone width="60%" height={24} />
      <View style={styles.dots}>
        <Bone width={22} height={8} radius={4} />
        {[0, 1, 2].map((i) => (
          <Bone key={i} width={8} height={8} radius={4} />
        ))}
      </View>
    </SkeletonGroup>
  );
}

const styles = StyleSheet.create({
  slider: { gap: 8, paddingHorizontal: 18, paddingTop: 10, paddingBottom: 12 },
  sliderHead: { paddingHorizontal: 18, paddingTop: 18 },
  dots: { flexDirection: 'row', gap: 6, marginTop: 12 },
  stack: { gap: CARD_GAP },
  trends: { gap: 9 },
  trend: { gap: 4 },
  row: { flexDirection: 'row', gap: CARD_GAP },
  shelf: { flexDirection: 'row', flexWrap: 'wrap', gap: CARD_GAP },
  shelfTile: {
    flexBasis: '45%',
    flexGrow: 1,
    maxWidth: '50%',
    minHeight: 84,
    borderRadius: 16,
    borderCurve: 'continuous',
    padding: 16,
    justifyContent: 'flex-end',
    gap: 6,
  },
});
