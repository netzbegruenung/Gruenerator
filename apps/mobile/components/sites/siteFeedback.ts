import { useNoticeStore } from '../../stores/noticeStore';

/** The success toast also announces itself to screen readers. */
export function confirmDone(message: string, description?: string) {
  useNoticeStore.getState().show('success', message, description);
}
