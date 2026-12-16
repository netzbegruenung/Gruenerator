import { useAnnouncement } from '@gruenerator/ui';
import { type ReactNode, type Ref } from 'react';
import { FiArrowLeft, FiEye } from 'react-icons/fi';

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
  /** The publish action. */
  publish: ReactNode;
  device: CanvasDevice;
  onDeviceChange: (device: CanvasDevice) => void;
  onPreview: () => void;
  onBack?: () => void;
  previewButtonRef?: Ref<HTMLButtonElement>;
  /** Who else is here and how to invite them; sits before undo. On a phone the site menu has it. */
  children?: ReactNode;
  /** Undo and redo; a viewer has nothing to undo. */
  editable?: boolean;
}

/** The Website editor's bar (`EditorTopBar`), bound to the site draft and its history. */
export function EditorHeader({
  save,
  menu,
  publish,
  device,
  onDeviceChange,
  onPreview,
  onBack,
  previewButtonRef,
  children,
  editable = true,
}: EditorHeaderProps) {
  const history = useDraftHistory();
  useUndoShortcuts(typeof window === 'undefined' ? null : window);
  useAnnouncement(SAVE_LABELS[save], 'polite');

  return (
    <EditorTopBar
      title="Website bearbeiten"
      start={
        <>
          {onBack && (
            <>
              <TopBarIconButton label="Zurück" onClick={onBack}>
                <FiArrowLeft />
              </TopBarIconButton>
              <TopBarDivider />
            </>
          )}
          <div className="flex min-w-0 items-center">{menu}</div>
          <SaveLabel quiet={save === 'saved'}>{SAVE_LABELS[save]}</SaveLabel>
        </>
      }
      center={<DeviceSwitch value={device} onChange={onDeviceChange} />}
      end={
        <>
          {children && <div className="flex items-center gap-xxs max-md:hidden">{children}</div>}
          {editable && (
            <>
              <HistoryButtons
                canUndo={history.canUndo}
                canRedo={history.canRedo}
                onUndo={history.undo}
                onRedo={history.redo}
              />
              {/* On a phone undo stands alone: preview moved into the site menu. */}
              <TopBarDivider className="max-md:hidden" />
            </>
          )}
          <TopBarIconButton
            ref={previewButtonRef}
            label="Vorschau"
            onClick={onPreview}
            className="max-md:hidden"
          >
            <FiEye />
          </TopBarIconButton>
          {publish}
        </>
      }
    />
  );
}
