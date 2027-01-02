import { Ionicons, type IoniconsIconName } from '@react-native-vector-icons/ionicons';
import { type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { BODY_FONT } from '../../theme';
import { useProjectSurface } from '../projekte/projectSurface';

import { SectionHeading } from './SectionHeading';

/** So viele Einträge zeigt ein Abschnitt, dessen Überschrift den Rest öffnet. */
export const PREVIEW_SHOWN = 3;
/** Der Abstand zwischen zwei Karten, auch in einer Liste. */
export const CARD_GAP = 12;
/** Hebt eine weiße Karte vom fast weißen Seitengrund ab. */
export const CARD_SHADOW = '0 2px 8px rgba(0, 0, 0, 0.05)';

/** Ein Abschnitt einer Übersicht: Überschrift, darunter Karten (Projekte, Termine). */
export function Section({
  title,
  onShowAll,
  isTestPhase,
  children,
}: {
  title: string;
  onShowAll?: () => void;
  isTestPhase?: boolean;
  children: ReactNode;
}) {
  return (
    <View style={styles.section}>
      <SectionHeading title={title} onShowAll={onShowAll} isTestPhase={isTestPhase} />
      <View>{children}</View>
    </View>
  );
}

/** Die Karten eines Abschnitts. */
export function Cards({ children }: { children: ReactNode }) {
  return <View style={styles.cards}>{children}</View>;
}

export function Note({ children }: { children: ReactNode }) {
  const surface = useProjectSurface();
  return <Text style={[styles.note, { color: surface.muted }]}>{children}</Text>;
}

/** Die runde Fläche für ein Symbol vor einem Eintrag. */
export function Badge({ children }: { children: ReactNode }) {
  const surface = useProjectSurface();
  return <View style={[styles.iconBadge, { backgroundColor: surface.plate }]}>{children}</View>;
}

/** Rundes Symbol für alles, was kein eigenes Bild hat (Notebooks, Rezepte). */
export function IconBadge({ icon }: { icon: IoniconsIconName }) {
  const surface = useProjectSurface();
  return (
    <Badge>
      <Ionicons name={icon} size={20} color={surface.muted} />
    </Badge>
  );
}

const styles = StyleSheet.create({
  section: { gap: CARD_GAP },
  cards: { gap: CARD_GAP },
  iconBadge: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  note: { fontFamily: BODY_FONT, fontSize: 15, lineHeight: 21 },
});
