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

/** The settings row each picker page belongs to, `friends.<friend>.<pane>`. */
const PANES: Record<FriendSettingsPane, true> = {
  uhrzeit: true,
  wochentage: true,
  projekt: true,
  landesverband: true,
  ordner: true,
  konnektor: true,
};

function isPane(value: string | undefined): value is FriendSettingsPane {
  return value !== undefined && value in PANES;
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
    <SettingsScreen
      title={
        pane ? getSettingsEntry(`friends.${friendId}.${pane}`).title : (friend?.title ?? 'Friend')
      }
    >
      <FriendSettingsDetail
        friendId={friendId}
        pane={pane}
        onOpenPane={(next) => router.push(friendSettingsHref(friendId, next))}
        onPicked={() => router.back()}
      />
    </SettingsScreen>
  );
}
