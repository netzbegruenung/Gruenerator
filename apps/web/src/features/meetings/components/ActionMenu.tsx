import { PillMenuContent, PillMenuItem } from '@gruenerator/shared/components/EditorChrome';
import { DropdownMenu, DropdownMenuTrigger } from '@gruenerator/ui';
import { useRef, type ReactNode } from 'react';

import { type NativeEditorBarAction } from '../../../hooks/useNativeEditorBar';

export interface MenuAction {
  label: string;
  run: () => void;
  /**
   * Waits until the menu has given the focus back to its button, so the dialog
   * it opens returns the focus there too.
   */
  opensDialog?: true;
}

/** The same entries for the app's own menu, see `useNativeEditorBar`. */
export const toBarActions = (actions: MenuAction[]): NativeEditorBarAction[] =>
  actions.map(({ label, run }) => ({
    id: label,
    label,
    run,
    ...(label === 'Löschen' && { destructive: true }),
  }));

export function ActionMenu({ children, actions }: { children: ReactNode; actions: MenuAction[] }) {
  const waiting = useRef<(() => void) | null>(null);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <PillMenuContent
        sideOffset={6}
        collisionPadding={16}
        onCloseAutoFocus={() => {
          waiting.current?.();
          waiting.current = null;
        }}
      >
        {actions.map(({ label, run, opensDialog }) => (
          <PillMenuItem
            key={label}
            onSelect={() => {
              if (opensDialog) waiting.current = run;
              else run();
            }}
          >
            {label}
          </PillMenuItem>
        ))}
      </PillMenuContent>
    </DropdownMenu>
  );
}
