import {
  setMentionLandesverbaende,
  setMentionLocale,
  syncBoards,
  syncCustomAgents,
  syncDocs,
  syncMcpServers,
  syncSheets,
  syncTextforms,
  syncUserAgents,
  syncUserNotebooks,
  useUserLandesverbaende,
  type MentionableFetch,
} from '@gruenerator/chat';
import { getGlobalApiClient, stripApiPrefix } from '@gruenerator/shared/api';
import { MENTION_RECIPES_KEY } from '@gruenerator/shared/grueneratoren';
import { useAuth } from '@gruenerator/shared/hooks';
import { notifyManager, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';

/**
 * Mobile counterpart to web's `useMentionablesQuery`.
 *
 * `filterMentionables` reads module-level lists that something has to fill from
 * the API. Web does that in its own hook; before this, mobile did not do it at
 * all, so `@` only ever offered the statically defined recipes, tools and
 * notebooks — boards, docs, sheets, the user's own notebooks and connected MCP
 * servers were silently missing, in the chat thread included.
 *
 * The endpoint→store mapping itself lives in `@gruenerator/chat`
 * (`lib/mentionableSync`), shared with web: the `@slug` a title becomes is the
 * key a typed mention resolves against, so the two platforms must derive it
 * identically. This hook only supplies mobile's HTTP client and React Query.
 */

const STALE_TIME = 60_000;

/**
 * The sync layer's `get` contract, backed by mobile's shared axios client.
 *
 * The shared sync layer spells full `/api/...` paths — web's chat ApiClient has
 * no base URL, so it must. Mobile's axios client already carries `/api` in its
 * `baseURL` (`EXPO_PUBLIC_API_URL`), so the same path would concatenate to
 * `/api/api/boards`. Stripping here keeps one spelling in the shared module.
 */
function useMentionableFetch(): MentionableFetch {
  return useMemo(
    () =>
      async <T>(path: string): Promise<T> => {
        const res = await getGlobalApiClient().get<T>(stripApiPrefix(path));
        return res.data;
      },
    []
  );
}

/**
 * Warms every dynamic mentionable list once `wanted`: a thread's composer asks at
 * mount, one that starts a chat when somebody touches it, so that opening the app
 * does not fetch eight lists. React Query deduplicates across the several
 * composers a screen may hold.
 *
 * Gated on an authenticated session: every endpoint here is behind auth, and
 * firing them on the login screen would only produce 401 noise.
 */
export function useMentionablesSync(wanted: boolean): void {
  const get = useMentionableFetch();
  const { isAuthenticated, locale } = useAuth();

  // Locale-filter the recipe and function lists (de-DE / de-AT / all), matching
  // web's ChatPage. Mobile never set this, so the module default pinned every
  // user to de-DE and Austrian users were offered German-only recipes and the
  // Bundestag/Abgeordnetenwatch functions.
  useEffect(() => {
    if (locale) setMentionLocale(locale);
  }, [locale]);

  // Dasselbe für die Landesverbands-Zuteilung, wie in webs ChatPage: LV-Rezepte
  // und -Notebooks stehen nur denen im Menü, die laut Profilrolle in der
  // Landesgeschäftsstelle dieses Verbands arbeiten. Mobil setzte das nie jemand,
  // also blieb der Modul-Default `null` („nicht bekannt") stehen und die
  // `@`-Liste bot die Rezepte aller elf Landesverbände an (#2931). Die Auflösung
  // bleibt unberührt — ein `@bayern` in einem alten Thread muss für alle weiter
  // auflösen.
  const { lvIds } = useUserLandesverbaende();
  useEffect(() => {
    setMentionLandesverbaende(lvIds);
  }, [lvIds]);

  // `notifyOnChangeProps: []`: the queries fill module-level lists as a side
  // effect and this hook returns nothing, so their status changes have no one to
  // inform. Without it each of the eight re-rendered the whole Composer twice
  // (fetching, then settled) — during the push animation of every chat opened
  // after the data went stale.
  const common = {
    staleTime: STALE_TIME,
    retry: 1,
    enabled: isAuthenticated && wanted,
    notifyOnChangeProps: [],
  };

  useQuery({
    queryKey: ['mention-custom-agents'],
    queryFn: () => syncCustomAgents(get),
    ...common,
  });
  useQuery({ queryKey: ['mention-user-agents'], queryFn: () => syncUserAgents(get), ...common });
  useQuery({ queryKey: MENTION_RECIPES_KEY, queryFn: () => syncTextforms(get), ...common });
  useQuery({ queryKey: ['mention-boards'], queryFn: () => syncBoards(get), ...common });
  useQuery({ queryKey: ['mention-docs'], queryFn: () => syncDocs(get), ...common });
  useQuery({ queryKey: ['mention-sheets'], queryFn: () => syncSheets(get), ...common });
  useQuery({
    queryKey: ['mention-user-notebooks'],
    queryFn: () => syncUserNotebooks(get),
    ...common,
  });
  useQuery({ queryKey: ['mention-mcp-servers'], queryFn: () => syncMcpServers(get), ...common });
}

/** Takes the version so that the React Compiler re-reads when it changes. */
function readAt<T>(_version: number, read: () => T): T {
  return read();
}

/**
 * Reads the module-level lists and reads again when one of them arrives: React
 * cannot see them change, and a surface may open before they are loaded.
 */
export function useMentionCatalog<T>(read: () => T): T {
  const cache = useQueryClient().getQueryCache();
  const version = useSyncExternalStore(
    useCallback((onChange) => cache.subscribe(notifyManager.batchCalls(onChange)), [cache]),
    () =>
      cache
        .findAll({ predicate: ({ queryKey }) => String(queryKey[0]).startsWith('mention-') })
        .reduce((sum, { state }) => sum + state.dataUpdateCount, 0)
  );
  return readAt(version, read);
}
