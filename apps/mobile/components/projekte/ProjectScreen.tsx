import { type MenuAction } from '@expo/ui/community/menu';
import { Ionicons, type IoniconsIconName } from '@react-native-vector-icons/ionicons';
import { Stack } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { useTheme } from '../../hooks/useTheme';
import { MenuActionSheet } from '../chat/MenuActionSheet';
import { SubpageScreen } from '../navigation/SubpageScreen';

import { useProjectSurface } from './projectSurface';

import type { SFSymbol } from 'sf-symbols-typescript';

interface HeaderMenu {
  icon: IoniconsIconName;
  sfSymbol: SFSymbol;
  /** Zugänglicher Name des Knopfs. */
  label: string;
  /** Steht über den Einträgen. */
  heading: string;
  actions: MenuAction[];
  onSelect: (id: string) => void;
  disabled?: boolean;
}

/**
 * Eine Seite im Projekt: native Kopfzeile, der Grund der Projekte und rechts ein
 * Menü. Auf iOS klappt es aus dem Knopf der Leiste auf (Liquid Glass), auf
 * Android öffnet es das Blatt, das die App überall für Menüs nimmt.
 */
export function ProjectScreen({
  title,
  isTestPhase,
  menu = null,
  search,
  children,
}: {
  title: string;
  isTestPhase?: boolean;
  menu?: HeaderMenu | null;
  search?: { placeholder: string; onChange: (query: string) => void };
  children: ReactNode;
}) {
  const theme = useTheme();
  const { page } = useProjectSurface();
  const [open, setOpen] = useState(false);
  const ios = Platform.OS === 'ios';
  // Ein einziger Eintrag braucht kein Menü: der Knopf löst ihn direkt aus.
  const only = menu?.actions.length === 1 ? menu.actions[0]! : null;
  const runOnly = () => {
    if (menu && only) menu.onSelect(only.id ?? only.title);
  };

  return (
    <SubpageScreen
      title={title}
      isTestPhase={isTestPhase}
      pageColor={page}
      {...(search && { search })}
      headerRight={
        ios ? null : menu ? (
          <Pressable
            onPress={only ? runOnly : () => setOpen(true)}
            disabled={menu.disabled}
            accessibilityRole="button"
            accessibilityLabel={only ? only.title : menu.label}
            style={styles.button}
          >
            <Ionicons name={menu.icon} size={24} color={theme.text} />
          </Pressable>
        ) : null
      }
    >
      {children}
      {menu && ios ? (
        <Stack.Toolbar placement="right">
          {only ? (
            <Stack.Toolbar.Button
              icon={menu.sfSymbol}
              accessibilityLabel={only.title}
              disabled={menu.disabled === true}
              onPress={runOnly}
            />
          ) : (
            <Stack.Toolbar.Menu
              icon={menu.sfSymbol}
              title={menu.heading}
              accessibilityLabel={menu.label}
              disabled={menu.disabled === true}
            >
              {menu.actions.map((action) => (
                <Stack.Toolbar.MenuAction
                  key={action.id ?? action.title}
                  destructive={action.attributes?.destructive === true}
                  onPress={() => menu.onSelect(action.id ?? action.title)}
                >
                  {action.title}
                </Stack.Toolbar.MenuAction>
              ))}
            </Stack.Toolbar.Menu>
          )}
        </Stack.Toolbar>
      ) : null}
      {menu && !ios && !only ? (
        <View>
          <MenuActionSheet
            visible={open}
            theme={theme}
            heading={menu.heading}
            actions={menu.actions}
            onSelect={menu.onSelect}
            onClose={() => setOpen(false)}
          />
        </View>
      ) : null}
    </SubpageScreen>
  );
}

const styles = StyleSheet.create({
  button: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
});
