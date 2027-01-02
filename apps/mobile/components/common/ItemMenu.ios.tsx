import { MenuView, type MenuAction } from '@expo/ui/community/menu';
import { Button, Host, Menu, RNHostView, Toggle } from '@expo/ui/swift-ui';
import { accessibilityLabel, disabled as isDisabled } from '@expo/ui/swift-ui/modifiers';
import { type ReactNode } from 'react';
import { View } from 'react-native';

import { actionsForScreenReader, type HoldMenuProps, type MenuButtonProps } from './itemMenuProps';

/**
 * A button that opens the system's menu, at the button. Not `MenuView`: that one passes no
 * accessible name on, and VoiceOver would read out a button without one.
 */
export function MenuButton({
  label,
  size,
  disabled = false,
  style,
  actions,
  onSelect,
  children,
}: MenuButtonProps) {
  return (
    <Host style={style} ignoreSafeArea="all">
      <Menu
        modifiers={[accessibilityLabel(label), isDisabled(disabled)]}
        label={
          <RNHostView matchContents boundedByHost>
            {size === undefined ? (
              <FullWidth>{children}</FullWidth>
            ) : (
              <View style={centred(size)}>{children}</View>
            )}
          </RNHostView>
        }
      >
        {actions.map((action) => (
          <Entry key={action.id ?? action.title} action={action} onSelect={onSelect} />
        ))}
      </Menu>
    </Host>
  );
}

function Entry({ action, onSelect }: { action: MenuAction; onSelect: (id: string) => void }) {
  const select = () => onSelect(action.id ?? action.title);
  if (action.state) {
    return <Toggle label={action.title} isOn={action.state === 'on'} onIsOnChange={select} />;
  }
  return (
    <Button
      label={action.title}
      onPress={select}
      modifiers={[isDisabled(action.attributes?.disabled === true)]}
      {...(action.attributes?.destructive && { role: 'destructive' as const })}
    />
  );
}

/** Holding an item opens its menu. The system watches for the press itself. */
export function HoldMenu({ style, children, actions, onSelect }: HoldMenuProps) {
  if (actions.length === 0) return <View style={style}>{children({})}</View>;
  return (
    <MenuView
      shouldOpenOnLongPress
      actions={actions}
      onPressAction={(e) => onSelect(e.nativeEvent.event)}
      style={style}
    >
      <FullWidth>{children(actionsForScreenReader({ actions, onSelect }))}</FullWidth>
    </MenuView>
  );
}

/** The host measures its content, so only a flexing child takes all the width there is. */
function FullWidth({ children }: { children: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row' }}>
      <View style={{ flex: 1 }}>{children}</View>
    </View>
  );
}

const centred = (size: number) =>
  ({ width: size, height: size, alignItems: 'center', justifyContent: 'center' }) as const;
