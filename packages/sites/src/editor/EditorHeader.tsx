import { cn } from '@gruenerator/shared/utils';
import { useAnnouncement } from '@gruenerator/ui';
import { type ReactNode } from 'react';
import { FiArrowLeft, FiSettings } from 'react-icons/fi';

import { useDraftHistory } from '../draft/SiteDraftContext';
import { type SaveStatus } from '../draft/useSiteDraftSession';

import {
  type CanvasDevice,
  DeviceSwitch,
  EditorTopBar,
  HistoryButtons,
  SaveLabel,
  TopBarDivider,
  TopBarIconButton,
} from './EditorTopBar';
import { GLASS_BAR } from './floating/glass';
import { useUndoShortcuts } from './useUndoShortcuts';

export { CANVAS_DEVICE_WIDTH, type CanvasDevice } from './EditorTopBar';

const SAVE_LABELS: Record<SaveStatus, string> = {
  saved: 'Gespeichert',
  saving: 'Wird gespeichert …',
  offline: 'Offline – Änderungen bleiben auf diesem Gerät',
};

interface EditorHeaderProps {
  save: SaveStatus;
  /** The site name with its menu. */
  menu: ReactNode;
  /** The publish action; the preview for people who cannot publish. */
  publish: ReactNode;
  device: CanvasDevice;
  onDeviceChange: (device: CanvasDevice) => void;
  /** Opens or closes Einstellungen; without it (phone tab bar, viewer) there is no button. */
  onSettings?: () => void;
  settingsOpen?: boolean;
  onBack?: () => void;
  /** Who else is here and how to invite them; sits before undo. On a phone the site menu has it. */
  children?: ReactNode;
  /** Undo and redo; a viewer has nothing to undo. */
  editable?: boolean;
  /** The blog workspace shows no page: no device switch, no undo of the page. */
  workspace?: 'site' | 'blog';
  /**
   * The page runs under the bar (it gets the room at its top, see `DraftPreview`); scrolled down,
   * `compact` shrinks the bar and turns it to glass, as the tab bar below does. A bar in the flow
   * that resized would resize the preview and move its scroll position, which flips it back.
   */
  overlay?: boolean;
  compact?: boolean;
}

/** The Website editor's bar (`EditorTopBar`), bound to the site draft and its history. */
export function EditorHeader({
  save,
  menu,
  publish,
  device,
  onDeviceChange,
  onSettings,
  settingsOpen = false,
  onBack,
  children,
  editable = true,
  workspace = 'site',
  overlay = false,
  compact = false,
}: EditorHeaderProps) {
  const history = useDraftHistory();
  const onPage = workspace === 'site';
  useUndoShortcuts(typeof window === 'undefined' || !onPage ? null : window);
  useAnnouncement(SAVE_LABELS[save], 'polite');

  return (
    <EditorTopBar
      title="Website bearbeiten"
      compact={compact}
      className={overlay ? cn('absolute inset-x-0 top-0 z-[100]', compact && GLASS_BAR) : undefined}
      start={
        <>
          {onBack && (
            <>
              <TopBarIconButton label="Zurück" onClick={onBack}>
                <FiArrowLeft />
              </TopBarIconButton>
              {/* On a phone the room goes to the site name. */}
              <TopBarDivider className="max-canvas-mobile:hidden" />
            </>
          )}
          <div className="flex min-w-0 items-center">{menu}</div>
          {/* Saving is the normal case and says nothing; only a problem does. */}
          {save === 'offline' && <SaveLabel quiet={false}>{SAVE_LABELS.offline}</SaveLabel>}
        </>
      }
      center={onPage ? <DeviceSwitch value={device} onChange={onDeviceChange} /> : null}
      end={
        <>
          {children && <div className="flex items-center gap-xxs max-md:hidden">{children}</div>}
          {editable && onPage && (
            <>
              <HistoryButtons
                canUndo={history.canUndo}
                canRedo={history.canRedo}
                onUndo={history.undo}
                onRedo={history.redo}
              />
              <TopBarDivider className="max-md:hidden" />
            </>
          )}
          {onSettings && (
            <TopBarIconButton label="Einstellungen" pressed={settingsOpen} onClick={onSettings}>
              <FiSettings />
            </TopBarIconButton>
          )}
          {publish}
        </>
      }
    />
  );
}
