import { MenuView, type MenuAction } from '@expo/ui/community/menu';
import { type GroupMember } from '@gruenerator/shared/groups';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '../../hooks/useTheme';
import { BODY_FONT } from '../../theme';
import { MenuActionSheet } from '../chat/MenuActionSheet';
import { ProfileAvatar } from '../common/ProfileAvatar';

import { useProjectSurface } from './projectSurface';

const INVITE_ACTIONS: MenuAction[] = [
  { id: 'mail', title: 'Per E-Mail einladen' },
  { id: 'copy', title: 'Einladungslink kopieren' },
];

/** Wer dabei ist und „Einladen": kein Widget, steht immer oben. */
export function ProjectPeopleRow({
  members,
  onShowMembers,
  invite,
}: {
  members: readonly GroupMember[];
  onShowMembers: () => void;
  /** null: die Person darf nicht einladen. */
  invite: { onMail: () => void; onCopyLink: () => void } | null;
}) {
  const theme = useTheme();
  const surface = useProjectSurface();
  const [open, setOpen] = useState(false);
  const count = members.length === 1 ? '1 Mitglied' : `${members.length} Mitglieder`;
  const run = (id: string) => (id === 'mail' ? invite?.onMail() : invite?.onCopyLink());

  const label = (
    <>
      <Ionicons name="person-add-outline" size={20} color={surface.onControl} />
      <Text maxFontSizeMultiplier={1.2} style={[styles.inviteText, { color: surface.onControl }]}>
        Einladen
      </Text>
    </>
  );
  const inviteStyle = [styles.invite, { backgroundColor: surface.control }];

  return (
    <View style={styles.row}>
      <Pressable
        onPress={onShowMembers}
        accessibilityRole="button"
        accessibilityLabel={`${count} ansehen`}
        style={styles.members}
      >
        <View style={styles.avatars}>
          {members.slice(0, 3).map((m, i) => (
            <View
              key={m.user_id}
              style={[styles.avatar, { borderColor: surface.page }, i > 0 && styles.overlap]}
            >
              <ProfileAvatar
                userId={m.user_id}
                displayName={m.display_name || m.first_name || 'Mitglied'}
                size={36}
                tone={{ soft: surface.plateStrong, accent: surface.onPlate }}
              />
            </View>
          ))}
        </View>
        <Text style={[styles.count, { color: surface.text }]} numberOfLines={1}>
          {count}
        </Text>
      </Pressable>
      {!invite ? null : Platform.OS === 'ios' ? (
        // Das Menü klappt aus dem Knopf auf, wie in der Kopfzeile.
        <MenuView
          style={styles.inviteMenu}
          actions={INVITE_ACTIONS}
          onPressAction={({ nativeEvent }) => run(nativeEvent.event)}
        >
          <View
            style={inviteStyle}
            accessible
            accessibilityRole="button"
            accessibilityLabel="Einladen"
          >
            {label}
          </View>
        </MenuView>
      ) : (
        <>
          <Pressable
            onPress={() => setOpen(true)}
            accessibilityRole="button"
            accessibilityLabel="Einladen"
            style={inviteStyle}
          >
            {label}
          </Pressable>
          <MenuActionSheet
            visible={open}
            theme={theme}
            heading="Einladen"
            actions={INVITE_ACTIONS}
            onSelect={run}
            onClose={() => setOpen(false)}
          />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 20,
  },
  members: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 },
  avatars: { flexDirection: 'row' },
  avatar: { borderRadius: 20, borderWidth: 2 },
  overlap: { marginLeft: -12 },
  count: { flexShrink: 1, fontFamily: BODY_FONT, fontSize: 16 },
  // SwiftUI misst seinen Inhalt hier nicht selbst: der Knopf braucht eine feste Größe.
  inviteMenu: { width: 146, height: 48 },
  invite: {
    height: 48,
    minWidth: 146,
    borderRadius: 24,
    paddingLeft: 16,
    paddingRight: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  inviteText: { fontFamily: BODY_FONT, fontSize: 17, fontWeight: '700' },
});
