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

interface HeaderButton {
  icon: IoniconsIconName;
  sfSymbol: SFSymbol;
  /** Zugänglicher Name des Knopfs. */
  label: string;
  onPress: () => void;
}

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
 * Eine Seite im Projekt: native Kopfzeile, weißer Grund und rechts Knöpfe oder ein
 * Menü. Auf iOS klappt es aus dem Knopf der Leiste auf (Liquid Glass), auf
 * Android öffnet es das Blatt, das die App überall für Menüs nimmt.
 */
export function ProjectScreen({
  title,
  menu = null,
  buttons = [],
  search,
  children,
}: {
  title: string;
  menu?: HeaderMenu | null;
  buttons?: readonly HeaderButton[];
  search?: { placeholder: string; focus?: boolean; onChange: (query: string) => void };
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
      pageColor={page}
      {...(search && { search })}
      headerRight={
        ios ? null : buttons.length > 0 ? (
          <View style={styles.buttons}>
            {buttons.map((button) => (
              <Pressable
                key={button.label}
                onPress={button.onPress}
                accessibilityRole="button"
                accessibilityLabel={button.label}
                style={styles.button}
              >
                <Ionicons name={button.icon} size={24} color={theme.text} />
              </Pressable>
            ))}
          </View>
        ) : menu ? (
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
      {ios && buttons.length > 0 ? (
        <Stack.Toolbar placement="right">
          {buttons.map((button) => (
            <Stack.Toolbar.Button
              key={button.label}
              icon={button.sfSymbol}
              accessibilityLabel={button.label}
              onPress={button.onPress}
            />
          ))}
        </Stack.Toolbar>
      ) : null}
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
  buttons: { flexDirection: 'row' },
  button: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
});
