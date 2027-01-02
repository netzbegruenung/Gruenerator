import { type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { typography } from '../../theme';
import { typeScale } from '../../theme/scale';
import { ProjectCard } from '../projekte/ProjectList';
import { useProjectSurface } from '../projekte/projectSurface';

import { Cards } from './CardSection';
import { type HoldPress } from './itemMenuProps';
import { SkeletonBar, SkeletonGroup } from './Skeleton';

const MIN_HEIGHT = 76;

/** One entry of Projekte or Termine: round symbol, title, `EntryLine`s below. */
export function EntryCard({
  title,
  badge,
  trailing,
  onPress,
  press,
  accessibilityLabel,
  hint,
  children,
}: {
  title: string;
  badge: ReactNode;
  /** At the right end, only where something is wrong. */
  trailing?: ReactNode;
  /** Without it there is nothing to open. */
  onPress?: () => void;
  /** From `HoldMenu`, where holding the entry opens a menu. */
  press?: HoldPress;
  /** Read out in place of the texts, as one. */
  accessibilityLabel?: string;
  /** For screen readers, where a press does not open the entry. */
  hint?: string;
  children?: ReactNode;
}) {
  const surface = useProjectSurface();
  const content = (
    <>
      {badge}
      <View style={styles.text}>
        <Text style={[styles.title, { color: surface.text }]} numberOfLines={2}>
          {title}
        </Text>
        {children}
      </View>
      {trailing}
    </>
  );
  return (
    <ProjectCard>
      {onPress ? (
        <Pressable
          onPress={onPress}
          {...press}
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
          accessibilityHint={hint}
          style={({ pressed }) => [styles.entry, pressed && styles.pressed]}
        >
          {content}
        </Pressable>
      ) : (
        <View style={styles.entry}>{content}</View>
      )}
    </ProjectCard>
  );
}

/** A grey line below the title. */
export function EntryLine({ children, lines }: { children: ReactNode; lines?: number }) {
  const surface = useProjectSurface();
  return (
    <Text style={[styles.line, { color: surface.muted }]} numberOfLines={lines}>
      {children}
    </Text>
  );
}

/** The cards in outline, without claiming to know how many there are. */
export function EntryCardsSkeleton() {
  return (
    <SkeletonGroup>
      <Cards>
        {[0, 1, 2].map((i) => (
          <SkeletonBar key={i} width="100%" height={MIN_HEIGHT} radius={24} />
        ))}
      </Cards>
    </SkeletonGroup>
  );
}

const styles = StyleSheet.create({
  entry: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: MIN_HEIGHT,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  pressed: { opacity: 0.6 },
  text: { flex: 1 },
  title: { ...typography.bodyBold, lineHeight: typeScale(22) },
  line: { ...typography.bodySmall, lineHeight: typeScale(19) },
});
