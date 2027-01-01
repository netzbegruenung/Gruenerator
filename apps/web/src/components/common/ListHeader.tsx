import {
  ListHeader as BaseListHeader,
  type ListHeaderProps as BaseProps,
  NewButton,
} from '@gruenerator/ui';
import { useNavigate } from 'react-router-dom';

import { ActionMenu, type MenuAction } from './ActionMenu';

interface ListHeaderProps extends Omit<BaseProps, 'onNavigate' | 'action'> {
  /** What the button „Neu“ offers. */
  actions: MenuAction[];
}

/** `ListHeader` from `@gruenerator/ui` that navigates in the router, with the menu „Neu“. */
export function ListHeader({ actions, ...props }: ListHeaderProps) {
  const navigate = useNavigate();
  return (
    <BaseListHeader
      {...props}
      onNavigate={(href) => void navigate(href)}
      action={
        <ActionMenu actions={actions}>
          <NewButton />
        </ActionMenu>
      }
    />
  );
}
