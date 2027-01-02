import { Tabs } from 'expo-router/tabs';
import { Platform } from 'react-native';

import { AppTabBar } from '../../components/navigation/AppTabBar';
import { NativeTabBar } from '../../components/navigation/NativeTabBar';

/**
 * The app's four homes on a bar at the foot, like the ChatGPT and Claude apps:
 * Start (the chat), Projekte, Workplace and Termine. Everything opened from
 * there (a chat, a project, a tool) is pushed onto `(focused)` above the bar,
 * so it has a real screen to go back to. The Friends are not a tab: their
 * faces sit top right on Start.
 *
 * Until 12/2026 the home was one pager with Chat and Arbeiten pills at the top,
 * and Projekte and the Workplace were pushed screens. Until 01/2027 the last
 * tab was Tools, and tools could be pinned in place of the two in the middle.
 *
 * iOS gets UIKit's tab bar (`NativeTabBar`): labels, Liquid Glass on iOS 26 and
 * the platform's own behaviour. Android keeps the drawn bar.
 */
export default function HomeLayout() {
  if (Platform.OS === 'ios') return <NativeTabBar />;
  return (
    <Tabs
      tabBar={(props) => <AppTabBar {...props} />}
      screenOptions={{ headerShown: false }}
      backBehavior="initialRoute"
    >
      <Tabs.Screen name="start" />
      <Tabs.Screen name="projekte" />
      <Tabs.Screen name="studio" />
      <Tabs.Screen name="termine" />
      <Tabs.Screen name="index" options={{ href: null }} />
    </Tabs>
  );
}
