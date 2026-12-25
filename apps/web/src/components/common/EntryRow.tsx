import { EntryRow as BaseEntryRow, type EntryRowProps } from '@gruenerator/ui';
import { useNavigate } from 'react-router-dom';

/** `EntryRow` from `@gruenerator/ui` that navigates in the router. */
export function EntryRow(props: Omit<EntryRowProps, 'onNavigate'>) {
  const navigate = useNavigate();
  return <BaseEntryRow {...props} onNavigate={(href) => void navigate(href)} />;
}
