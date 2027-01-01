import {
  siteChatbotSettingsSchema,
  type SiteListItem,
  type SiteRole,
} from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';

import { publishOutcome } from '../components/sites/siteDetail';

/**
 * Sites in the app: the overview's list, and what the detail screen manages outside the editor.
 * Every call is a REST endpoint of `sitesContract`; the draft itself (texts, images, design)
 * lives in the editor's Y.Doc and is never written from here.
 */
export const SITES_LIST_QUERY_KEY = ['sites', 'list'] as const;
const siteKey = (id: string, part: string) => ['sites', id, part] as const;

export function invalidateSites(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: ['sites'] });
}

export function useSiteList() {
  return useQuery({
    queryKey: SITES_LIST_QUERY_KEY,
    queryFn: async () => {
      const res = await getContractsClient().sites.listSites();
      if (res.status !== 200) throw new Error('Websites konnten nicht geladen werden');
      return res.body;
    },
  });
}

/** One site from the list: the detail screen needs nothing the list does not carry. */
export function useSiteFromList(id: string): {
  site: SiteListItem | null;
  publicOrigin: string | null;
  isLoading: boolean;
  isError: boolean;
  refetch: () => void;
} {
  const list = useSiteList();
  return {
    site: list.data?.sites.find((s) => s.id === id) ?? null,
    publicOrigin: list.data?.public_origin ?? null,
    isLoading: list.isLoading,
    isError: list.isError,
    refetch: () => void list.refetch(),
  };
}

/**
 * Open changes and page count of the draft. Asked anew on every visit, because the draft changes
 * in the web editor. `null` while loading and on a server without the endpoint.
 */
export function useSiteDraftStatus(id: string) {
  const query = useQuery({
    queryKey: siteKey(id, 'draft-status'),
    staleTime: 0,
    retry: false,
    queryFn: async () => {
      const res = await getContractsClient().sites.getSiteDraftStatus({ params: { id } });
      if (res.status !== 200) throw new Error('Der Entwurf konnte nicht gelesen werden');
      return res.body;
    },
  });
  return { status: query.data ?? null, refetch: query.refetch };
}

export function usePublishSite(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (publish: boolean) => {
      const res = await getContractsClient().sites.publishSite({
        params: { id },
        body: { publish },
      });
      return publishOutcome(res);
    },
    onSuccess: (outcome) => {
      if (outcome.kind === 'ok') void invalidateSites(queryClient);
    },
  });
}

/** Only the address: every other field of `PUT /api/sites/:id` belongs to the editor. */
export function useChangeAddress(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (subdomain: string) => {
      const res = await getContractsClient().sites.updateSite({
        params: { id },
        body: { subdomain },
      });
      if (res.status !== 200) {
        const error = (res.body as { error?: string } | null)?.error;
        throw new Error(error ?? 'Die Adresse konnte nicht geändert werden');
      }
    },
    onSuccess: () => void invalidateSites(queryClient),
  });
}

export async function checkAddress(subdomain: string) {
  const res = await getContractsClient().sites.checkSubdomain({ query: { subdomain } });
  if (res.status !== 200) throw new Error('Die Adresse konnte nicht geprüft werden');
  return res.body;
}

export function useDeleteSite(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const res = await getContractsClient().sites.deleteSite({ params: { id }, body: {} });
      if (res.status !== 200) throw new Error('Die Website konnte nicht gelöscht werden');
    },
    onSuccess: () => void invalidateSites(queryClient),
  });
}

export function useSiteDomain(id: string, enabled: boolean) {
  return useQuery({
    queryKey: siteKey(id, 'domain'),
    enabled,
    queryFn: async () => {
      const res = await getContractsClient().sites.getSiteDomain({ params: { id } });
      if (res.status !== 200) throw new Error('Die Domain konnte nicht geladen werden');
      return res.body;
    },
  });
}

export function useCheckSiteDomain(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const res = await getContractsClient().sites.checkSiteDomain({ params: { id }, body: {} });
      if (res.status !== 200) throw new Error('Die Domain konnte nicht geprüft werden');
      return res.body;
    },
    onSuccess: (body) => queryClient.setQueryData(siteKey(id, 'domain'), body),
  });
}

/** A refused member change: `last_admin`, `not_eligible`, `not_personal`, or none. */
export class SiteMemberChangeError extends Error {
  constructor(
    message: string,
    readonly code: 'last_admin' | 'not_eligible' | 'not_personal' | null
  ) {
    super(message);
    this.name = 'SiteMemberChangeError';
  }
}

function memberError(body: unknown, fallback: string): SiteMemberChangeError {
  const b = body as { error?: string; code?: SiteMemberChangeError['code'] } | null;
  return new SiteMemberChangeError(b?.error ?? fallback, b?.code ?? null);
}

export function useSiteMembers(id: string, enabled: boolean) {
  return useQuery({
    queryKey: siteKey(id, 'members'),
    enabled,
    queryFn: async () => {
      const res = await getContractsClient().sites.listSiteMembers({ params: { id } });
      if (res.status !== 200) throw new Error('Die Mitglieder konnten nicht geladen werden');
      return res.body.members;
    },
  });
}

export function useSiteGroups(id: string, enabled: boolean) {
  return useQuery({
    queryKey: siteKey(id, 'groups'),
    enabled,
    queryFn: async () => {
      const res = await getContractsClient().sites.listSiteGroups({ params: { id } });
      if (res.status !== 200) throw new Error('Die Projekte konnten nicht geladen werden');
      return res.body.groups;
    },
  });
}

export function useSiteSharingMutations(id: string) {
  const queryClient = useQueryClient();
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['sites', id] });
  const client = () => getContractsClient().sites;

  const setRole = useMutation({
    mutationFn: async ({ userId, role }: { userId: string; role: SiteRole }) => {
      const res = await client().setSiteMemberRole({ params: { id, userId }, body: { role } });
      if (res.status !== 200) throw memberError(res.body, 'Die Rolle konnte nicht geändert werden');
    },
    onSuccess: refresh,
  });
  const removeMember = useMutation({
    mutationFn: async (userId: string) => {
      const res = await client().removeSiteMember({ params: { id, userId } });
      if (res.status !== 204)
        throw memberError(res.body, 'Die Person konnte nicht entfernt werden');
    },
    onSuccess: refresh,
  });
  const setGroup = useMutation({
    mutationFn: async ({ groupId, write }: { groupId: string; write: boolean }) => {
      const res = await client().setSiteGroup({ params: { id, groupId }, body: { write } });
      if (res.status !== 200) throw memberError(res.body, 'Das Teilen mit dem Projekt ging nicht');
    },
    onSuccess: refresh,
  });
  const removeGroup = useMutation({
    mutationFn: async (groupId: string) => {
      const res = await client().removeSiteGroup({ params: { id, groupId } });
      if (res.status !== 204)
        throw memberError(res.body, 'Das Projekt konnte nicht entfernt werden');
    },
    onSuccess: refresh,
  });
  return { setRole, removeMember, setGroup, removeGroup };
}

export const CHATBOTS_QUERY_KEY = ['sites', 'chatbots'] as const;

/**
 * The person's Chatbots (own ones and those of Websites she administers). `null` when Chatbots are
 * not available to her (the API answers 404 then); the screen shows no section.
 */
export function useChatbotList() {
  return useQuery({
    queryKey: CHATBOTS_QUERY_KEY,
    queryFn: async () => {
      const res = await getContractsClient().chatbots.listChatbots();
      if (res.status === 404) return null;
      if (res.status !== 200) throw new Error('Chatbots konnten nicht geladen werden');
      return res.body;
    },
  });
}

/**
 * Switches a Chatbot on or off. The API takes only the full settings, so the current ones are
 * read first and sent back with `enabled` changed; everything else stays as the editor left it.
 */
export function useSetChatbotEnabled() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, enabled }: { id: string; enabled: boolean }) => {
      const client = getContractsClient().chatbots;
      const current = await client.getChatbot({ params: { id } });
      if (current.status !== 200 || !current.body.chatbot) {
        throw new Error('Der Chatbot konnte nicht geladen werden');
      }
      const res = await client.setChatbot({
        params: { id },
        body: siteChatbotSettingsSchema.parse({ ...current.body.chatbot, enabled }),
      });
      if (res.status !== 200) {
        const error = (res.body as { error?: string } | null)?.error;
        throw new Error(error ?? 'Der Chatbot konnte nicht geändert werden');
      }
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: CHATBOTS_QUERY_KEY }),
  });
}
