import { useAuthStore } from '@gruenerator/shared/stores';
import { type ComponentProps } from 'react';

import { DEV_AUTH_BYPASS } from '../../services/devAuth';
import { usePendingAttachmentStore } from '../../stores/pendingAttachmentStore';
import { WaveformIcon } from '../voice/WaveformIcon';

import { BottomComposerBar } from './BottomComposerBar';

/** How a new conversation begins: with a turn, with text left unsent, or talking. */
export interface ChatStart {
  text?: string;
  draft?: string;
  voice?: boolean;
}

/**
 * The composer of a page that opens a new conversation (Start, a Projekt). It
 * starts one rather than posting into one, so a picked file is queued and the
 * new thread's composer picks it up on mount, along with the text typed so far,
 * which waits there unsent.
 */
export function StartComposer({
  onStart,
  ...bar
}: {
  onStart: (start: ChatStart) => void;
} & Pick<ComponentProps<typeof BottomComposerBar>, 'besideModel' | 'onPlusMenuTop' | 'surface'>) {
  // Instance admins only, like the API: audio leaves through Mistral's global
  // endpoint. The emulator's bypass user stands in for one.
  const canCall = useAuthStore((s) => s.user?.is_admin === true) || DEV_AUTH_BYPASS;

  return (
    <BottomComposerBar
      {...bar}
      variant="adaptive"
      placeholder="Frage oder Aufgabe…"
      onSend={(text) => onStart({ text })}
      showActionSheet
      onAttach={(attachments, draft) => {
        attachments.forEach(usePendingAttachmentStore.getState().add);
        onStart({ draft });
      }}
      // A call is a chat like any other: it opens a new one, already talking.
      {...(canCall && {
        accessoryBesideAction: true,
        accessory: {
          icon: WaveformIcon,
          onPress: () => onStart({ voice: true }),
          accessibilityLabel: 'Sprachgespräch starten',
        },
      })}
    />
  );
}
