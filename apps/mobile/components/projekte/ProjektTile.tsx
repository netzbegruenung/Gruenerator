import { Ionicons } from '@react-native-vector-icons/ionicons';
import { Pressable, StyleSheet, Text, useColorScheme, View } from 'react-native';

import { type GroupSummary } from '../../hooks/useGroups';
import { HEADING_FONT_BOLD, BODY_FONT } from '../../theme';
import { getToolTheme } from '../../theme/toolTheme';
import { GroupAvatar } from '../workplace/GroupAvatar';

import { groupColorTone } from './groupColorTone';

/**
 * One project as web's ProjektTile: a square card, the avatar and the kind
 * (personal or shared) on top, name and meta at the foot. Same tones as web:
 * a chosen project colour, else the Projekte tone.
 */
export function ProjektTile({
  group,
  meta,
  size,
  onPress,
}: {
  group: GroupSummary;
  meta: string;
  size: number;
  onPress(): void;
}) {
  const dark = useColorScheme() === 'dark';
  // Both tone sets are the audited contrast pairs from web, in both modes.
  const base = getToolTheme('projekte', dark);
  const tone = groupColorTone(group.color, dark) ?? {
    bg: base.tile,
    title: base.title,
    desc: base.desc,
  };
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${group.name}, ${meta}`}
      style={({ pressed }) => [
        styles.tile,
        {
          width: size,
          height: size,
          backgroundColor: tone.bg,
        },
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.top}>
        <GroupAvatar
          groupId={group.id}
          name={group.name}
          avatarUrl={group.avatar_url}
          size={40}
          // As web's TileCard badge: a translucent white disc in the tile's tone.
          colors={{
            fill: dark ? 'rgba(255,255,255,0.1)' : 'rgba(255,255,255,0.7)',
            ink: tone.title,
          }}
        />
        <Ionicons
          name={(group.member_count ?? 1) > 1 ? 'people' : 'person'}
          size={18}
          color={tone.title}
        />
      </View>
      <View>
        <Text style={[styles.name, { color: tone.title }]} numberOfLines={2}>
          {group.name}
        </Text>
        <Text style={[styles.meta, { color: tone.desc }]} numberOfLines={1}>
          {meta}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: {
    borderRadius: 20,
    padding: 16,
    justifyContent: 'space-between',
  },
  pressed: { opacity: 0.8, transform: [{ scale: 0.98 }] },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  name: { fontFamily: HEADING_FONT_BOLD, fontSize: 16, lineHeight: 20 },
  meta: { fontFamily: BODY_FONT, fontSize: 13, marginTop: 2 },
});
