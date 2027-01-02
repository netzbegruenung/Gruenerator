import { Ionicons } from '@react-native-vector-icons/ionicons';
import { type ComponentProps } from 'react';

import { EntryCard, EntryLine } from '../common/EntryCard';

import { type EntryKind, KIND_LABELS, KindBadge } from './KindBadge';
import { useErrorColor } from './OverviewList';

/** An entry of Termine as the card both tabs share, with the symbol of its kind. */
export function TermineCard({
  kind,
  isMixed,
  hasError,
  children,
  ...card
}: Omit<ComponentProps<typeof EntryCard>, 'badge' | 'trailing'> & {
  kind: EntryKind;
  /** In a list of several kinds: the name of the kind in place of the lines. */
  isMixed?: boolean;
  /** Something is wrong with this entry. */
  hasError?: boolean;
}) {
  const errorColor = useErrorColor();
  return (
    <EntryCard
      {...card}
      badge={<KindBadge kind={kind} />}
      trailing={hasError && <Ionicons name="alert-circle-outline" size={22} color={errorColor} />}
    >
      {isMixed ? <EntryLine>{KIND_LABELS[kind]}</EntryLine> : children}
    </EntryCard>
  );
}
