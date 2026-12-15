import './canvasHost';
import {
  pushRecentColor,
  type CanvasRecentColorsService,
  type CanvasRecentColorsState,
} from '@ggraphic/editor/services';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useAuthStore } from '../../stores/authStore';
import {
  USER_DEFAULTS_QUERY_KEY,
  useSetUserDefault,
  useUserDefault,
  type UserDefaultsQueryData,
} from '../user-defaults/userDefaultsQueries';

const NO_COLORS: readonly string[] = [];

/** Only strings survive: the account blob is free JSON and may hold anything. */
function storedColors(value: unknown): readonly string[] {
  return Array.isArray(value) ? value.filter((c): c is string => typeof c === 'string') : NO_COLORS;
}

/**
 * The colour panel's "Zuletzt verwendet" on the account (`user_defaults.canvasEditor.recentColors`).
 * Without a session (shared links, guests) the list lives in the open editor only.
 */
export function useCanvasRecentColors(): CanvasRecentColorsState {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const queryClient = useQueryClient();
  const { value } = useUserDefault('canvasEditor', 'recentColors');
  const { mutate } = useSetUserDefault<'canvasEditor', 'recentColors'>();
  const [localColors, setLocalColors] = useState<readonly string[]>(NO_COLORS);

  const accountColors = useMemo(() => storedColors(value), [value]);
  // The list last sent. The optimistic cache write sits behind an await in
  // `onMutate`, so a second pick right after the first would read the old cache
  // and drop the first. Once the cache moves, it is the source again.
  const lastSent = useRef<readonly string[] | null>(null);
  useEffect(() => {
    lastSent.current = null;
  }, [value]);

  const push = useCallback(
    (color: string) => {
      if (!isAuthenticated) {
        setLocalColors((list) => pushRecentColor(list, color));
        return;
      }
      const current = queryClient.getQueryData<UserDefaultsQueryData>(USER_DEFAULTS_QUERY_KEY);
      const base =
        lastSent.current ?? storedColors(current?.userDefaults?.canvasEditor?.recentColors);
      const next = pushRecentColor(base, color);
      lastSent.current = next;
      mutate({ generator: 'canvasEditor', key: 'recentColors', value: [...next] });
    },
    [isAuthenticated, queryClient, mutate]
  );

  return { colors: isAuthenticated ? accountColors : localColors, push };
}

export const canvasRecentColors: CanvasRecentColorsService = {
  useRecentColors: useCanvasRecentColors,
};
