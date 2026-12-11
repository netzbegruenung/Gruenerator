import {
  type LandesverbandAudience,
  type LandesverbandSituation,
  type LandesverbandSpokespersonInput,
  type NotebookSourcePriority,
  type landesverbandDetailSchema,
  type landesverbandSkillEntrySchema,
  type myLandesverbandScopeSchema,
} from '@gruenerator/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type z } from 'zod';

import {
  fetchMyLandesverbandScopes,
  fetchLandesverbandDetail,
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
  fetchLandesverbandRecipeSections,
  setLandesverbandRecipeSection,
  fetchLandesverbandCategoryPriorities,
  setLandesverbandCategoryPriority,
} from '../../../hooks/useLandesverbandAdminTyped';
import { useAuthStore } from '../../../stores/authStore';

export type LandesverbandScope = z.infer<typeof myLandesverbandScopeSchema>;

export type LandesverbandDetail = z.infer<typeof landesverbandDetailSchema>;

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
    mutationFn: ({
      mention,
      note,
      audience,
    }: {
      mention: string;
      note: string | null;
      audience: LandesverbandAudience;
    }) => setLandesverbandRecipeNote(landesverbandId!, mention, note, audience),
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
    mutationFn: ({
      textFormId,
      audience,
    }: {
      textFormId: string;
      /** `null` nimmt die Freigabe zurück; erneutes Teilen ändert die Reichweite. */
      audience: LandesverbandAudience | null;
    }) =>
      audience
        ? addLandesverbandRecipeShare(landesverbandId!, textFormId, audience)
        : removeLandesverbandRecipeShare(landesverbandId!, textFormId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['landesverband-recipe-shares', landesverbandId] });
    },
  });
}

export function useLandesverbandRecipeSections(landesverbandId: string | null, mention: string) {
  return useQuery({
    queryKey: ['landesverband-recipe-sections', landesverbandId, mention],
    queryFn: () => fetchLandesverbandRecipeSections(landesverbandId!, mention),
    enabled: Boolean(landesverbandId),
    staleTime: 10_000,
  });
}

export function useSetLandesverbandRecipeSection(landesverbandId: string | null, mention: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ sectionKey, text }: { sectionKey: string; text: string | null }) =>
      setLandesverbandRecipeSection(landesverbandId!, mention, sectionKey, text),
    onSuccess: () => {
      void qc.invalidateQueries({
        queryKey: ['landesverband-recipe-sections', landesverbandId, mention],
      });
      void qc.invalidateQueries({ queryKey: ['landesverband-skills', landesverbandId] });
    },
  });
}

export function useLandesverbandCategoryPriorities(landesverbandId: string | null) {
  return useQuery({
    queryKey: ['landesverband-category-priorities', landesverbandId],
    queryFn: () => fetchLandesverbandCategoryPriorities(landesverbandId!),
    enabled: Boolean(landesverbandId),
    staleTime: 10_000,
  });
}

export function useSetLandesverbandCategoryPriority(landesverbandId: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      contentType,
      priority,
    }: {
      contentType: string;
      priority: NotebookSourcePriority;
    }) => setLandesverbandCategoryPriority(landesverbandId!, contentType, priority),
    onSettled: () => {
      void qc.invalidateQueries({
        queryKey: ['landesverband-category-priorities', landesverbandId],
      });
    },
  });
}
