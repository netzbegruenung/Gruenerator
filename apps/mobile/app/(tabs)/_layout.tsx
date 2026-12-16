import { Tabs } from 'expo-router/tabs';
import { Platform } from 'react-native';

import { AppTabBar } from '../../components/navigation/AppTabBar';
import { NativeTabBar } from '../../components/navigation/NativeTabBar';

/**
 * The app's four homes on a bar at the foot, like the ChatGPT and Claude apps:
 * Start (the chat), two places a person chooses (Projekte and the Workplace
 * unless a tool was pinned there, `stores/tabBarStore`) and Tools. Everything opened from
 * there (a chat, a project, a tool) is pushed onto `(focused)` above the bar,
 * so it has a real screen to go back to.
 *
 * Until 12/2026 the home was one pager with Chat and Arbeiten pills at the top,
 * and Projekte and the Workplace were pushed screens. Arbeiten went into the
 * Workplace (Studio and Office on one page, as on web) and into Tools.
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
      <Tabs.Screen name="tools" />
      {/* Tools that can be pinned in place of Projekte or the Workplace. */}
      <Tabs.Screen name="tab-marktplatz" />
      <Tabs.Screen name="tab-uebersetzer" />
      <Tabs.Screen name="tab-parteitage" />
      <Tabs.Screen name="tab-sites" />
      <Tabs.Screen name="index" options={{ href: null }} />
    </Tabs>
  );
}
