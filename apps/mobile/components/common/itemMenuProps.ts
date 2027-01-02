import { type MenuAction } from '@expo/ui/community/menu';
import { type ReactNode } from 'react';
import { type PressableProps, type StyleProp, type ViewStyle } from 'react-native';

interface ItemMenuProps {
  actions: MenuAction[];
  onSelect: (id: string) => void;
  /** What the menu acts on: stands above Android's sheet. On iOS the menu is at the item. */
  heading?: string;
  style?: StyleProp<ViewStyle>;
}

export interface MenuButtonProps extends ItemMenuProps {
  /** The button's accessible name. */
  label: string;
  /** A square button with a centred icon; without it `children` fills the width. */
  size?: number;
  disabled?: boolean;
  children: ReactNode;
}

/** What the held item's own `Pressable` takes. Screen readers get the entries as its actions. */
export type HoldPress = Pick<
  PressableProps,
  'accessibilityActions' | 'onAccessibilityAction' | 'onLongPress'
>;

export interface HoldMenuProps extends ItemMenuProps {
  children: (press: HoldPress) => ReactNode;
}

export function actionsForScreenReader({
  actions,
  onSelect,
}: Pick<ItemMenuProps, 'actions' | 'onSelect'>): HoldPress {
  return {
    accessibilityActions: actions.map((a) => ({ name: a.id ?? a.title, label: a.title })),
    onAccessibilityAction: (e) => onSelect(e.nativeEvent.actionName),
  };
}
