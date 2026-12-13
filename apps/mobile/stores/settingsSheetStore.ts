import { type FriendId } from '@gruenerator/contracts';
import { create } from 'zustand';

/**
 * Which pane of the settings sheet is showing. `null` is the root list.
 *
 * Everything the settings surface can do is one of these — there is no pushed
 * screen and no second modal, so a detail never animates over its own parent.
 */
export type SettingsDetail =
  | 'friend'
  | 'roles'
  | 'theme'
  | 'chatBackground'
  | 'locale'
  | 'accessibility'
  | 'privacy'
  | 'notifications'
  | 'hiddenMembers'
  | 'deleteAccount'
  | 'friendSettings'
  | 'friendHour'
  | 'friendProject'
  | 'friendLandesverband';

/**
 * Where „Zurück“ leads from a pane that is not reached from the root list.
 * Without an entry it is the root.
 */
export const SETTINGS_DETAIL_PARENT: Partial<Record<SettingsDetail, SettingsDetail>> = {
  friendHour: 'friendSettings',
  friendProject: 'friendSettings',
  friendLandesverband: 'friendSettings',
};

interface SettingsSheetState {
  isOpen: boolean;
  detail: SettingsDetail | null;
  /** The Grünerator Friend whose settings the `friend*` panes show. */
  friendId: FriendId | null;
  /** Opens the sheet, optionally straight onto a detail pane. */
  open: (detail?: SettingsDetail) => void;
  /** Opens the sheet on one friend's settings. */
  openFriend: (friendId: FriendId) => void;
  setDetail: (detail: SettingsDetail | null) => void;
  close: () => void;
}

/**
 * Settings live in a bottom sheet mounted once at the root, not on a route.
 *
 * The surface is a handful of rows and short lists; a tab in the navigator meant
 * a full screen push on the way in and a second, differently-animated modal on
 * the way into every picker. One sheet that swaps its own content keeps every
 * transition the same — the composer's "+" menu already works this way.
 *
 * Not persisted: an open sheet should not survive a restart.
 */
export const useSettingsSheetStore = create<SettingsSheetState>((set) => ({
  isOpen: false,
  detail: null,
  friendId: null,
  open: (detail) => set({ isOpen: true, detail: detail ?? null }),
  openFriend: (friendId) => set({ isOpen: true, detail: 'friendSettings', friendId }),
  setDetail: (detail) => set({ detail }),
  // Reset to the root so reopening never lands in the pane the user left behind.
  close: () => set({ isOpen: false, detail: null }),
}));
