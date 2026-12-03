import {
  type LandesverbandSituation,
  type LandesverbandSpokespersonInput,
  type landesverbandSkillEntrySchema,
  type myLandesverbandScopeSchema,
} from '@gruenerator/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type z } from 'zod';

import {
  fetchMyLandesverbandScopes,
  fetchLandesverbandDetail,
  updateLandesverbandGreeting,
  fetchLandesverbandSkills,
  setLandesverbandSkillHidden,
  fetchLandesverbandUsers,
  fetchLandesverbandContent,
  updateLandesverbandSituation,
  replaceLandesverbandSpokespeople,
  setLandesverbandRecipeNote,
  fetchLandesverbandRecipeShares,
  addLandesverbandRecipeShare,
  removeLandesverbandRecipeShare,
} from '../../../hooks/useLandesverbandAdminTyped';
import { useAuthStore } from '../../../stores/authStore';

export type LandesverbandScope = z.infer<typeof myLandesverbandScopeSchema>;

export interface LandesverbandDetail {
  id: string;
  name: string;
  country: 'DE' | 'AT';
  greetingText: string | null;
  memberCount: number;
}

export type LandesverbandSkillEntry = z.infer<typeof landesverbandSkillEntrySchema>;

export interface LandesverbandUserSummary {
  id: string;
  displayName: string | null;
  email: string | null;
  joinedAt: string | null;
  emailVerified: boolean;
}

/**
 * Single source of truth for "which LV(s) does the current user
 * administer" — shared by `RequireAdmin`'s `lvAdmin` gate and
 * `LandesverbandSwitcher`. Only fetched for authenticated users; a global
 * instance-admin gets every Landesverband back (see the router's `mine`
 * handler), not just ones they were explicitly assigned to.
 */
export function useMyLandesverbandAdminScopes() {
  const isAuthenticated = useAuthStore((s) => Boolean(s.user));
  return useQuery<LandesverbandScope[]>({
    queryKey: ['my-landesverband-scopes'],
    queryFn: fetchMyLandesverbandScopes,
    enabled: isAuthenticated,
    staleTime: 60_000,
  });
}

export function useLandesverbandDetail(landesverbandId: string | null) {
  return useQuery<LandesverbandDetail>({
    queryKey: ['landesverband-detail', landesverbandId],
    queryFn: () => fetchLandesverbandDetail(landesverbandId!),
    enabled: Boolean(landesverbandId),
    staleTime: 10_000,
  });
}

export function useUpdateLandesverbandGreeting() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      landesverbandId,
      greetingText,
    }: {
      landesverbandId: string;
      greetingText: string | null;
    }) => updateLandesverbandGreeting(landesverbandId, greetingText),
    onSuccess: (_data, variables) => {
      void qc.invalidateQueries({ queryKey: ['landesverband-detail', variables.landesverbandId] });
    },
  });
}

export function useLandesverbandSkills(landesverbandId: string | null) {
  return useQuery<LandesverbandSkillEntry[]>({
    queryKey: ['landesverband-skills', landesverbandId],
    queryFn: () => fetchLandesverbandSkills(landesverbandId!),
    enabled: Boolean(landesverbandId),
    staleTime: 10_000,
  });
}

export function useSetLandesverbandSkillHidden(landesverbandId: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ mention, hidden }: { mention: string; hidden: boolean }) =>
      setLandesverbandSkillHidden(landesverbandId!, mention, hidden),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['landesverband-skills', landesverbandId] });
    },
  });
}

export function useLandesverbandUsers(landesverbandId: string | null) {
  return useQuery<LandesverbandUserSummary[]>({
    queryKey: ['landesverband-users', landesverbandId],
    queryFn: () => fetchLandesverbandUsers(landesverbandId!),
    enabled: Boolean(landesverbandId),
    staleTime: 10_000,
  });
}

export function useLandesverbandContent(landesverbandId: string | null) {
  return useQuery({
    queryKey: ['landesverband-content', landesverbandId],
    queryFn: () => fetchLandesverbandContent(landesverbandId!),
    enabled: Boolean(landesverbandId),
    staleTime: 10_000,
  });
}

export function useUpdateLandesverbandSituation(landesverbandId: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (situation: LandesverbandSituation) =>
      updateLandesverbandSituation(landesverbandId!, situation),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['landesverband-content', landesverbandId] });
    },
  });
}

export function useReplaceLandesverbandSpokespeople(landesverbandId: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (people: LandesverbandSpokespersonInput[]) =>
      replaceLandesverbandSpokespeople(landesverbandId!, people),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['landesverband-content', landesverbandId] });
    },
  });
}

export function useSetLandesverbandRecipeNote(landesverbandId: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ mention, note }: { mention: string; note: string | null }) =>
      setLandesverbandRecipeNote(landesverbandId!, mention, note),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['landesverband-skills', landesverbandId] });
    },
  });
}

export function useLandesverbandRecipeShares(landesverbandId: string | null) {
  return useQuery({
    queryKey: ['landesverband-recipe-shares', landesverbandId],
    queryFn: () => fetchLandesverbandRecipeShares(landesverbandId!),
    enabled: Boolean(landesverbandId),
    staleTime: 10_000,
  });
}

export function useToggleLandesverbandRecipeShare(landesverbandId: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ textFormId, shared }: { textFormId: string; shared: boolean }) =>
      shared
        ? addLandesverbandRecipeShare(landesverbandId!, textFormId)
        : removeLandesverbandRecipeShare(landesverbandId!, textFormId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['landesverband-recipe-shares', landesverbandId] });
    },
  });
}
