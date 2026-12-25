import { memo, useEffect, useMemo, useRef } from 'react';

import { useAssignableMembers } from '../hooks/useAssignableMembers';

import { RobotAvatar } from '@/components/common/RobotAvatar';

export interface MentionUser {
  userId: string;
  displayName: string;
  avatarRobotId: number;
}

interface UserMentionPopoverProps {
  boardId: string | undefined;
  query: string;
  visible: boolean;
  anchorRect: { x: number; y: number } | null;
  onSelect: (user: MentionUser) => void;
  onDismiss: () => void;
  selectedIndex: number;
}

const MAX_PEOPLE = 6;

/**
 * People of the board plus the Grünerator bot. Since 11/2026 boards offer no
 * agents any more (#6122): a bot mention runs the default agent, and recipes
 * stand in front of the agents everywhere else.
 */
export const UserMentionPopover = memo(function UserMentionPopover({
  boardId,
  query,
  visible,
  anchorRect,
  onSelect,
  selectedIndex,
}: UserMentionPopoverProps) {
  const listRef = useRef<HTMLDivElement>(null);

  const { data: members = [] } = useAssignableMembers(visible ? boardId : undefined);

  const botMember = useMemo(() => members.find((m) => m.source === 'bot'), [members]);

  const people = useMemo(() => {
    const q = query.toLowerCase();
    return members
      .filter((m) => m.source !== 'bot')
      .filter((m) => {
        const name = (m.display_name || m.first_name || '').toLowerCase();
        return !q || name.includes(q);
      })
      .slice(0, MAX_PEOPLE);
  }, [members, query]);

  // A direct "@Grünerator" tag for the general assistant. Surfaces when the
  // query is empty or matches the bot's name, so typing "@grü" still finds it.
  const botName = botMember?.display_name || botMember?.first_name || 'Grünerator';
  const botQuery = query.trim().toLowerCase();
  const showBotEntry = !!botMember && (!botQuery || botName.toLowerCase().includes(botQuery));

  const botIndex = people.length;
  const total = people.length + (showBotEntry ? 1 : 0);
  const activeIndex = total > 0 ? Math.min(selectedIndex, total - 1) : 0;

  // Keep the keyboard-highlighted row in view.
  useEffect(() => {
    listRef.current
      ?.querySelector(`[data-mention-index="${activeIndex}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  if (!visible || !anchorRect) return null;

  const containerClass =
    'fixed z-50 w-64 rounded-lg border border-grey-200 dark:border-grey-700 bg-background-pure shadow-lg overflow-hidden';
  const containerStyle = {
    left: anchorRect.x,
    top: anchorRect.y - 4,
    transform: 'translateY(-100%)',
  } as const;

  const rowClass = (isSelected: boolean) =>
    `flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-sm transition-colors bg-transparent border-none cursor-pointer ${
      isSelected
        ? 'bg-primary-50 dark:bg-primary-900/20 text-primary-700 dark:text-primary-300'
        : 'text-foreground hover:bg-grey-100 dark:hover:bg-grey-800'
    }`;

  if (people.length === 0 && !showBotEntry) return null;

  return (
    <div className={containerClass} style={containerStyle}>
      <div ref={listRef} className="max-h-60 overflow-y-auto py-1">
        {people.length > 0 && (
          <div className="px-3 pt-1.5 pb-0.5">
            <span className="text-[10px] font-medium uppercase tracking-wide text-grey-400">
              Personen
            </span>
          </div>
        )}
        {people.map((member, i) => {
          const name = member.display_name || member.first_name || 'Unbekannt';
          return (
            <button
              key={member.user_id}
              data-mention-index={i}
              onMouseDown={(e) => {
                e.preventDefault();
                onSelect({
                  userId: member.user_id,
                  displayName: name,
                  avatarRobotId: member.avatar_robot_id || 1,
                });
              }}
              className={rowClass(i === activeIndex)}
            >
              <RobotAvatar
                robotId={member.avatar_robot_id || 1}
                userId={member.user_id}
                displayName={name}
                sizePx={20}
                className="w-5 h-5 shrink-0"
                alt=""
              />
              <span className="truncate">{name}</span>
            </button>
          );
        })}

        {showBotEntry && botMember && (
          <button
            data-mention-index={botIndex}
            onMouseDown={(e) => {
              e.preventDefault();
              onSelect({
                userId: botMember.user_id,
                displayName: botName,
                avatarRobotId: botMember.avatar_robot_id || 1,
              });
            }}
            className={rowClass(botIndex === activeIndex)}
          >
            <RobotAvatar
              robotId={botMember.avatar_robot_id || 1}
              displayName={botName}
              sizePx={20}
              className="w-5 h-5 shrink-0"
              alt=""
            />
            <span className="truncate">{botName}</span>
          </button>
        )}
      </div>
    </div>
  );
});
