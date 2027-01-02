import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { useTheme } from '../../hooks/useTheme';
import { MenuActionSheet } from '../chat/MenuActionSheet';

import { actionsForScreenReader, type HoldMenuProps, type MenuButtonProps } from './itemMenuProps';

function useMenuSheet({
  actions,
  onSelect,
  heading,
}: Pick<MenuButtonProps, 'actions' | 'onSelect' | 'heading'>) {
  const theme = useTheme();
  const [isOpen, setOpen] = useState(false);
  return {
    open: () => setOpen(true),
    sheet: (
      <MenuActionSheet
        visible={isOpen}
        theme={theme}
        heading={heading}
        actions={actions}
        onSelect={onSelect}
        onClose={() => setOpen(false)}
      />
    ),
  };
}

/** A button that opens a menu: here the app's sheet, on iOS the system's menu (`.ios.tsx`). */
export function MenuButton({ label, size, disabled, style, children, ...menu }: MenuButtonProps) {
  const { open, sheet } = useMenuSheet(menu);
  return (
    <>
      <Pressable
        onPress={open}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={({ pressed }) => [style, pressed && { opacity: 0.6 }]}
      >
        {/* The label above says it all; a row inside would be read out a second time. */}
        <View
          importantForAccessibility="no-hide-descendants"
          style={size !== undefined && centred(size)}
        >
          {children}
        </View>
      </Pressable>
      {sheet}
    </>
  );
}

/** Holding an item opens its menu, in the same two forms. */
export function HoldMenu({ style, children, ...menu }: HoldMenuProps) {
  const { open, sheet } = useMenuSheet(menu);
  if (menu.actions.length === 0) return <View style={style}>{children({})}</View>;
  return (
    <View style={style}>
      {children({ ...actionsForScreenReader(menu), onLongPress: open })}
      {sheet}
    </View>
  );
}

const centred = (size: number) =>
  ({ width: size, height: size, alignItems: 'center', justifyContent: 'center' }) as const;
