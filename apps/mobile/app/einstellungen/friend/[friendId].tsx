import { friendIdSchema } from '@gruenerator/contracts';
import { FRIENDS } from '@gruenerator/shared/agents';
import { getSettingsEntry } from '@gruenerator/shared/settings';
import { router, useLocalSearchParams } from 'expo-router';

import { FriendSettingsDetail } from '../../../components/settings/FriendSettingsDetail';
import {
  friendSettingsHref,
  type FriendSettingsPane,
} from '../../../components/settings/openSettings';
import { SettingsScreen } from '../../../components/settings/SettingsScreen';

const PANE_TITLES: Record<FriendSettingsPane, string> = {
  uhrzeit: getSettingsEntry('friends.social.uhrzeit').title,
  projekt: getSettingsEntry('friends.social.projekt').title,
  landesverband: getSettingsEntry('friends.social.landesverband').title,
  ordner: getSettingsEntry('friends.social.ordner').title,
  konnektor: getSettingsEntry('friends.social.konnektor').title,
};

function isPane(value: string | undefined): value is FriendSettingsPane {
  return value !== undefined && value in PANE_TITLES;
}

/**
 * A Friend's settings and, with `?pane=…`, one of its pickers: the same route
 * pushed again, so every picker has the platform's back gesture.
 */
export default function FriendSettingsScreen() {
  const params = useLocalSearchParams<{ friendId: string; pane?: string }>();
  const parsed = friendIdSchema.safeParse(params.friendId);
  const friendId = parsed.success ? parsed.data : null;
  const pane = isPane(params.pane) ? params.pane : undefined;
  const friend = FRIENDS.find((f) => f.id === friendId);
  if (!friendId) return null;

  return (
    <SettingsScreen title={pane ? PANE_TITLES[pane] : (friend?.title ?? 'Friend')}>
      <FriendSettingsDetail
        friendId={friendId}
        pane={pane}
        onOpenPane={(next) => router.push(friendSettingsHref(friendId, next))}
        onPicked={() => router.back()}
      />
    </SettingsScreen>
  );
}
