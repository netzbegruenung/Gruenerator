import { type FriendId } from '@gruenerator/contracts';
import { router, type Href } from 'expo-router';

/** The settings pages below `/einstellungen`, by their path segment. */
export type SettingsPage =
  | 'konto'
  | 'avatar'
  | 'rollen'
  | 'darstellung'
  | 'region'
  | 'bedienungshilfen'
  | 'benachrichtigungen'
  | 'datenschutz'
  | 'ausgeblendet'
  | 'konto-loeschen';

/** A Friend's settings, and the pickers its main page opens. */
export type FriendSettingsPane =
  'uhrzeit' | 'wochentage' | 'projekt' | 'landesverband' | 'ordner' | 'konnektor';

export function settingsHref(page?: SettingsPage): Href {
  return (page ? `/einstellungen/${page}` : '/einstellungen') as Href;
}

export function friendSettingsHref(friendId: FriendId, pane?: FriendSettingsPane): Href {
  return {
    pathname: '/einstellungen/friend/[friendId]',
    params: pane ? { friendId, pane } : { friendId },
  } as Href;
}

/**
 * Opens the settings, from anywhere: they are a pushed page, so every entry
 * point (profile menu, drawer, a Friend's gear, a collection's avatar picker)
 * lands in the same stack and „Zurück" leads where it came from.
 */
export function openSettings(page?: SettingsPage): void {
  router.push(settingsHref(page));
}

export function openFriendSettings(friendId: FriendId): void {
  router.push(friendSettingsHref(friendId));
}
