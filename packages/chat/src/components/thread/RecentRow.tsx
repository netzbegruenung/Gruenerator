'use client';

import { type RecentItem } from '@gruenerator/contracts';
import { type MouseEvent, Suspense, useState } from 'react';

import { useChatNavigation } from '../../context/ChatNavigationContext';
import { useExternalThread } from '../../context/ExternalThreadContext';
import { cn } from '../../lib/utils';
import { useChatConfigStore } from '../../stores/chatConfigStore';
import { useAgentStore } from '../../stores/chatStore';

import { RecentKindIcon } from './RecentKindIcon';
import { MoreButton, ROW_CLASS, RowEnd } from './RowEnd';

/** A line of „Zuletzt" that is not one of the runtime's chats. */
export function RecentRow({ item }: { item: RecentItem }) {
  const nav = useChatNavigation();
  const external = useExternalThread();
  const renderMenu = useChatConfigStore((s) => s.renderRecentMenu);
  const [menuMounted, setMenuMounted] = useState(false);
  const isActive = external?.activePath === item.href;

  const open = (e: MouseEvent) => {
    // Leave new-tab / new-window / "open in background" to the browser.
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (!nav) return;
    e.preventDefault();
    if (item.kind === 'chat') useAgentStore.getState().setChatViewMode('thread');
    // A notebook resumes the conversation this browser holds for it.
    if (item.kind === 'notebook' && external) external.onClick(item.href);
    else nav.navigate(item.href);
  };

  const more = <MoreButton onActivate={() => setMenuMounted(true)} />;
  const menu =
    renderMenu && item.isOwner && item.kind !== 'chat' ? (
      menuMounted ? (
        <Suspense fallback={more}>{renderMenu(item)}</Suspense>
      ) : (
        more
      )
    ) : null;

  return (
    <div
      className={cn(ROW_CLASS, isActive && 'bg-secondary-100 font-medium dark:bg-secondary-800/60')}
    >
      <a
        href={item.href}
        onClick={open}
        aria-current={isActive ? 'page' : undefined}
        className="flex min-w-0 flex-1 items-center self-stretch"
      >
        <span className="truncate text-[15px]">{item.title}</span>
      </a>
      <RowEnd icon={<RecentKindIcon kind={item.kind} />} menu={menu} />
    </div>
  );
}
