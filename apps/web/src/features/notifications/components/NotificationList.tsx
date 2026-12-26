import {
  useDismissAllNotifications,
  useDismissNotification,
  useMarkNotificationRead,
} from '@gruenerator/shared/notifications';
import { Button, ItemGroup, ItemSeparator, Separator } from '@gruenerator/ui';
import { useQueryClient } from '@tanstack/react-query';
import { CheckCheck } from 'lucide-react';
import { memo, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';

import { useNotifications } from '../hooks/useNotifications';
import {
  groupByCategory,
  groupNotifications,
  formatShortTime,
} from '../utils/notificationGrouping';

import NotificationGroupComponent from './NotificationGroup';
import NotificationItem from './NotificationItem';

import type { Notification } from '../types';

const EMPTY: Notification[] = [];

const NotificationList = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const {
    data: notifications = EMPTY,
    hasNextPage,
    fetchNextPage,
    isFetchingNextPage,
  } = useNotifications();
  const { mutate: markAsRead } = useMarkNotificationRead();
  const { mutate: dismiss } = useDismissNotification();
  const { mutate: dismissAll } = useDismissAllNotifications();

  const grouped = useMemo(() => groupNotifications(notifications), [notifications]);
  const sections = useMemo(() => groupByCategory(grouped), [grouped]);

  const handleMarkAsRead = useCallback((id: string) => markAsRead(id), [markAsRead]);
  const handleDismiss = useCallback((id: string) => dismiss(id), [dismiss]);

  const refreshProfile = useCallback(
    () => void queryClient.invalidateQueries({ queryKey: ['profileData'] }),
    [queryClient]
  );
  const refreshFriends = useCallback(
    () => void queryClient.invalidateQueries({ queryKey: ['friends'] }),
    [queryClient]
  );

  // Rendered as the body of the notifications Popover (its own surface, not the
  // account menu): a sticky header with "Alle erledigt", then a natively
  // scrolling list so action buttons, links and pagination behave normally.
  return (
    <div>
      <div className="flex items-center justify-between border-b border-border px-md py-sm">
        <span className="text-sm font-medium text-foreground-heading">Benachrichtigungen</span>
        {notifications.length > 0 && (
          <Button
            variant="ghost"
            size="sm"
            className="h-auto px-1.5 py-0.5 text-[0.65rem] font-normal text-foreground"
            onClick={() => dismissAll()}
          >
            <CheckCheck className="mr-0.5 size-3" />
            Alle erledigt
          </Button>
        )}
      </div>

      {notifications.length === 0 ? (
        <div className="px-md py-lg text-center text-sm text-grey-400 dark:text-grey-500">
          Keine neuen Benachrichtigungen
        </div>
      ) : (
        <div className="max-h-[360px] overflow-y-auto">
          {sections.map((section, sectionIdx) => (
            <div key={section.category}>
              {sectionIdx > 0 && <Separator />}
              <div className="px-md pt-sm pb-xs">
                <span className="text-[0.65rem] font-semibold text-grey-400 dark:text-grey-500 uppercase tracking-wider">
                  {section.label}
                </span>
              </div>
              <ItemGroup>
                {section.entries.map((entry, idx) => {
                  const key = entry.kind === 'group' ? entry.key : entry.notification.id;
                  return (
                    <div key={key}>
                      {idx > 0 && <ItemSeparator />}
                      {entry.kind === 'group' ? (
                        <NotificationGroupComponent
                          items={entry.items}
                          formatTime={formatShortTime}
                          onMarkAsRead={handleMarkAsRead}
                          onDismiss={handleDismiss}
                          navigate={navigate}
                          refreshProfile={refreshProfile}
                          refreshFriends={refreshFriends}
                        />
                      ) : (
                        <NotificationItem
                          notification={entry.notification}
                          formatTime={formatShortTime}
                          onMarkAsRead={handleMarkAsRead}
                          onDismiss={handleDismiss}
                          navigate={navigate}
                          refreshProfile={refreshProfile}
                          refreshFriends={refreshFriends}
                        />
                      )}
                    </div>
                  );
                })}
              </ItemGroup>
            </div>
          ))}
          {hasNextPage && (
            <>
              <Separator />
              <div className="p-2 text-center">
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-xs"
                  onClick={() => void fetchNextPage()}
                  disabled={isFetchingNextPage}
                >
                  {isFetchingNextPage ? 'Laden...' : 'Mehr laden'}
                </Button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};

export default memo(NotificationList);
