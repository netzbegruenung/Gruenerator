import { type MenuAction } from '@expo/ui/community/menu';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useMemo } from 'react';

import { useTheme } from '../../hooks/useTheme';
import { MenuButton } from '../common/ItemMenu';

import { buildItemMenuActions } from './shareMenu';

interface ModerationMenuButtonProps {
  /** Author name, for the accessibility label. */
  name: string | null;
  canReport: boolean;
  canHide: boolean;
  onReport: () => void;
  onHide: () => void;
  /** Verwaltung der Freigabe (Rolle, Entfernen), steht vor Melden/Ausblenden im selben Menü. */
  shareActions?: MenuAction[];
  onShareAction?: (id: string) => void;
  iconSize?: number;
}

/**
 * One quiet "…" per post, comment or shared item instead of several visible actions.
 * The menu is rendered here, so inside a BottomSheet it stays inside that
 * sheet's children (iOS cannot present a sibling Modal over an open one).
 */
export function ModerationMenuButton({
  name,
  canReport,
  canHide,
  onReport,
  onHide,
  shareActions,
  onShareAction,
  iconSize = 20,
}: ModerationMenuButtonProps) {
  const theme = useTheme();
  const actions = useMemo(
    () => buildItemMenuActions(shareActions ?? [], canReport, canHide),
    [shareActions, canReport, canHide]
  );
  if (actions.length === 0) return null;

  return (
    <MenuButton
      label={name ? `Weitere Optionen für ${name}` : 'Weitere Optionen'}
      actions={actions}
      onSelect={(id) => {
        if (id === 'report') onReport();
        else if (id === 'hide') onHide();
        else onShareAction?.(id);
      }}
      size={44}
    >
      <Ionicons name="ellipsis-horizontal" size={iconSize} color={theme.textSecondary} />
    </MenuButton>
  );
}
