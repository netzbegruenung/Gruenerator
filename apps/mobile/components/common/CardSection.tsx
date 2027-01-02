import { Children, type ReactNode, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { BODY_FONT } from '../../theme';
import { useProjectSurface } from '../projekte/projectSurface';

/** Ein Abschnitt einer Übersicht: Überschrift, darunter Karten (Projekte, Termine). */
export function Section({ title, children }: { title: string; children: ReactNode }) {
  const surface = useProjectSurface();
  return (
    <View>
      <Text accessibilityRole="header" style={[styles.title, { color: surface.text }]}>
        {title}
      </Text>
      {children}
    </View>
  );
}

/** Die Karten eines Abschnitts, auf `limit` gekürzt, bis die Person den Rest will. */
export function Cards({ limit, children }: { limit: number; children: ReactNode }) {
  const surface = useProjectSurface();
  const [expanded, setExpanded] = useState(false);
  const cards = Children.toArray(children);
  return (
    <>
      <View style={styles.cards}>{expanded ? cards : cards.slice(0, limit)}</View>
      {cards.length > limit && (
        <Pressable
          onPress={() => setExpanded((v) => !v)}
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          style={styles.footer}
        >
          <Text style={[styles.footerText, { color: surface.muted }]}>
            {expanded ? 'Weniger anzeigen' : `Alle ${cards.length} anzeigen`}
          </Text>
        </Pressable>
      )}
    </>
  );
}

export function Note({ children }: { children: ReactNode }) {
  const surface = useProjectSurface();
  return <Text style={[styles.note, { color: surface.muted }]}>{children}</Text>;
}

const styles = StyleSheet.create({
  title: { fontFamily: BODY_FONT, fontSize: 20, lineHeight: 26, marginBottom: 12 },
  cards: { gap: 12 },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 48 },
  footerText: { fontFamily: BODY_FONT, fontSize: 14 },
  note: { fontFamily: BODY_FONT, fontSize: 15, lineHeight: 21 },
});
