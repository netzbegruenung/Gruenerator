import { type RecentKind } from '@gruenerator/contracts';
import { RECENT_KIND_LABELS } from '@gruenerator/shared/hooks';
import {
  FileText,
  Image,
  type LucideIcon,
  MessageCircle,
  NotebookText,
  SquareKanban,
  Video,
} from 'lucide-react';

export const RECENT_KIND_ICONS: Record<RecentKind, LucideIcon> = {
  chat: MessageCircle,
  doc: FileText,
  sharepic: Image,
  board: SquareKanban,
  video: Video,
  notebook: NotebookText,
};

/** The format of a row, at its right end. `chat` is a chat a sharepic was made in. */
export function RecentKindIcon({ kind }: { kind: RecentKind }) {
  const Icon = kind === 'chat' ? Image : RECENT_KIND_ICONS[kind];
  return (
    <Icon
      role="img"
      aria-label={RECENT_KIND_LABELS[kind]}
      strokeWidth={1.8}
      className="size-4 text-grey-500 dark:text-grey-400"
    />
  );
}
