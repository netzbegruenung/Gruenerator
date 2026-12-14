import { useState } from 'react';

import { useTabBarClearance } from '../../hooks/useTabBarClearance';
import { spacing } from '../../theme';

import { BottomComposerBar } from './BottomComposerBar';
import { Fab } from './Fab';

/**
 * A page's search as a round button bottom right. Tapped, it opens the search
 * field where the Start tab's composer sits, focused, and filters as the
 * person types. Closed or left empty, it folds back into the button and the
 * search is reset. Place it as the last child of the screen's column.
 */
export function SearchFab({
  placeholder,
  accessibilityLabel,
  onChange,
}: {
  placeholder: string;
  accessibilityLabel: string;
  onChange: (query: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const bottom = useTabBarClearance(spacing.small);

  const close = () => {
    onChange('');
    setOpen(false);
  };

  if (!open) {
    return (
      <Fab
        icon="search"
        accessibilityLabel={accessibilityLabel}
        onPress={() => setOpen(true)}
        style={{ bottom }}
      />
    );
  }
  return (
    <BottomComposerBar
      placeholder={placeholder}
      submitAs="search"
      autoFocus
      onTextChange={onChange}
      onSend={() => false}
      onDismissEmpty={close}
      onClose={close}
    />
  );
}
