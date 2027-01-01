import { landesverbandTitle } from '@gruenerator/shared/agents';
import { landesverbandOptions } from '@gruenerator/shared/groups';
import { useAuth } from '@gruenerator/shared/hooks';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { type GroupDetail, useUpdateGroupInfo } from '../../../hooks/useGroups';
import { useTheme } from '../../../hooks/useTheme';
import { useNoticeStore } from '../../../stores/noticeStore';
import { BODY_FONT } from '../../../theme';
import { ProjectCard } from '../ProjectList';

import { AdvancedSettings, SettingHint, SwitchSetting } from './SettingRows';

/** Welche Rezepte Chats im Projekt nutzen (nur Admins, speichert sofort), wie im Web. */
export function RecipeSettings({ groupId, group }: { groupId: string; group: GroupDetail }) {
  const theme = useTheme();
  const { locale } = useAuth();
  const { mutate, isPending, variables } = useUpdateGroupInfo(groupId);
  // Bis der neue Stand geladen ist, steht schon die gewählte Einstellung da.
  const saving = isPending ? variables : undefined;
  const landesverband =
    saving?.landesverband !== undefined ? saving.landesverband : (group.landesverband ?? null);
  const exclusive = saving?.recipesExclusive ?? group.recipes_exclusive === true;
  const lvTitle = landesverband ? landesverbandTitle(landesverband) : null;
  const save = (body: Parameters<typeof mutate>[0]) =>
    mutate(body, {
      onError: (error: Error) => useNoticeStore.getState().show('error', error.message),
    });

  return (
    <AdvancedSettings
      active={[...(lvTitle ? [lvTitle] : []), ...(exclusive ? ['Nur Projekt-Rezepte'] : [])]}
    >
      <Text style={[styles.label, { color: theme.text }]}>Landesverband</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.scroll}>
        <View style={styles.chips} accessibilityRole="radiogroup">
          {[
            { id: null, title: 'Keiner' },
            ...landesverbandOptions(group.audience, locale, landesverband),
          ].map((option) => {
            const selected = option.id === landesverband;
            return (
              <Pressable
                key={option.id ?? 'none'}
                onPress={() => {
                  if (!selected) save({ landesverband: option.id });
                }}
                disabled={isPending}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected, disabled: isPending }}
                style={[
                  styles.chip,
                  { backgroundColor: selected ? theme.text : theme.buttonBackground },
                ]}
              >
                <Text
                  style={[styles.chipText, { color: selected ? theme.background : theme.text }]}
                >
                  {option.title}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
      <SettingHint>Chats schreiben mit seinen Rezepten.</SettingHint>
      {group.is_system ? null : (
        <ProjectCard>
          <SwitchSetting
            title="Nur Projekt-Rezepte verwenden"
            hint="Andere Rezepte nutzt der Chat nur, wenn du sie mit @ auswählst."
            value={exclusive}
            onChange={(next) => save({ recipesExclusive: next })}
            disabled={isPending}
            last
          />
        </ProjectCard>
      )}
    </AdvancedSettings>
  );
}

const styles = StyleSheet.create({
  label: { fontFamily: BODY_FONT, fontSize: 15 },
  scroll: { flexGrow: 0 },
  chips: { flexDirection: 'row', gap: 8 },
  chip: { minHeight: 44, justifyContent: 'center', borderRadius: 22, paddingHorizontal: 16 },
  chipText: { fontFamily: BODY_FONT, fontSize: 15 },
});
