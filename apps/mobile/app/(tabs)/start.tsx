import { StatusBar } from 'expo-status-bar';
import { useColorScheme } from 'react-native';

import { SunriseBackground } from '../../components/common/SunriseBackground';
import { ScreenScaffold } from '../../components/navigation/ScreenScaffold';
import { WorkplaceChatPage } from '../../components/workplace/WorkplaceChatPage';

/**
 * The Start tab: the greeting and the composer, nothing else. The thread
 * drawer sits behind the menu button and a right swipe; the profile menu
 * top right.
 */
export default function StartScreen() {
  const isDark = useColorScheme() === 'dark';
  return (
    <ScreenScaffold title="" backdrop={<SunriseBackground />}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <WorkplaceChatPage />
    </ScreenScaffold>
  );
}
