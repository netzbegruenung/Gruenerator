import { StatusBar } from 'expo-status-bar';
import { useColorScheme } from 'react-native';

import { SunriseBackground } from '../../components/common/SunriseBackground';
import { FriendsButton } from '../../components/friends/FriendsButton';
import { ScreenScaffold } from '../../components/navigation/ScreenScaffold';
import { WorkplaceChatPage } from '../../components/workplace/WorkplaceChatPage';

/**
 * The Start tab: the greeting and the composer, nothing else. The thread
 * drawer sits behind the menu button and a right swipe; the Friends look in
 * top right.
 */
export default function StartScreen() {
  const isDark = useColorScheme() === 'dark';
  return (
    <ScreenScaffold title="" backdrop={<SunriseBackground />} headerRight={<FriendsButton />}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <WorkplaceChatPage />
    </ScreenScaffold>
  );
}
