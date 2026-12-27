import { Ionicons, type IoniconsIconName } from '@react-native-vector-icons/ionicons';
import { type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { BODY_FONT } from '../../theme';

import { useProjectSurface } from './projectSurface';

/** Eine Karte auf einer Projektseite: weiße Fläche mit weichem Schatten, wie im Web. */
export function ProjectCard({
  style,
  children,
}: {
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const surface = useProjectSurface();
  return <View style={[styles.card, { backgroundColor: surface.card }, style]}>{children}</View>;
}

/** Eine Zeile in einer Karte des Projekts. */
export function ProjectListItem({
  divider = false,
  onPress,
  accessibilityLabel,
  children,
}: {
  /** Trennlinie zur Zeile darüber. */
  divider?: boolean;
  /** Ohne gibt es nichts zu öffnen: die Zeile ist dann kein Knopf. */
  onPress?: () => void;
  accessibilityLabel: string;
  children: ReactNode;
}) {
  const surface = useProjectSurface();
  const style = [
    styles.item,
    divider && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: surface.line },
  ];
  if (!onPress) {
    return (
      <View style={style} accessible accessibilityLabel={accessibilityLabel}>
        {children}
      </View>
    );
  }
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [...style, pressed && styles.pressed]}
    >
      {children}
    </Pressable>
  );
}

/** Ein Bereich als Zeile, auch als Kopf einer Karte: Symbol, Name, Pfeil. */
export function ProjectAreaRow({
  icon,
  title,
  ...item
}: {
  icon: IoniconsIconName;
  title: string;
  divider?: boolean;
  onPress: () => void;
}) {
  const surface = useProjectSurface();
  return (
    <ProjectListItem {...item} accessibilityLabel={title}>
      <View style={styles.area}>
        <Ionicons name={icon} size={22} color={surface.muted} />
        <Text style={[styles.areaTitle, { color: surface.text }]} numberOfLines={1}>
          {title}
        </Text>
        <Ionicons name="chevron-forward" size={18} color={surface.muted} />
      </View>
    </ProjectListItem>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 24,
    borderCurve: 'continuous',
    boxShadow: '0 2px 8px rgba(0, 0, 0, 0.05)',
    overflow: 'hidden',
  },
  item: { paddingHorizontal: 20 },
  pressed: { opacity: 0.6 },
  area: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60 },
  areaTitle: { flex: 1, fontFamily: BODY_FONT, fontSize: 17 },
});
