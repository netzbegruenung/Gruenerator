/**
 * useLandesverbandAdminTyped — typed ts-rest client wrappers for the
 * Landesverband-Admin self-service surface (LV-scoped Rezepte
 * visibility, own member list, own scopes).
 */
import {
  type LandesverbandAudience,
  type LandesverbandSituation,
  type LandesverbandSpokespersonInput,
  type NotebookSourcePriority,
} from '@gruenerator/contracts';
import { ApiError, getContractsClient } from '@gruenerator/shared/api';

export async function fetchMyLandesverbandScopes() {
  const client = getContractsClient();
  const result = await client.landesverbandAdmin.mine();
  if (result.status !== 200) {
    throw new ApiError(
      result.status,
      `Failed to fetch Landesverband scopes (HTTP ${result.status})`
    );
  }
  return result.body.data;
}

export async function fetchLandesverbandDetail(landesverbandId: string) {
  const client = getContractsClient();
  const result = await client.landesverbandAdmin.get({ params: { landesverbandId } });
  if (result.status !== 200) {
    throw new ApiError(result.status, `Failed to fetch Landesverband (HTTP ${result.status})`);
  }
  return result.body.data;
}

export async function fetchLandesverbandSkills(landesverbandId: string) {
  const client = getContractsClient();
  const result = await client.landesverbandAdmin.listSkills({ params: { landesverbandId } });
  if (result.status !== 200) {
    throw new ApiError(
      result.status,
      `Failed to fetch Landesverband skills (HTTP ${result.status})`
    );
  }
  return result.body.data;
}

export async function setLandesverbandSkillHidden(
  landesverbandId: string,
  mention: string,
  hidden: boolean
): Promise<void> {
  const client = getContractsClient();
  const result = await client.landesverbandAdmin.setSkillHidden({
    params: { landesverbandId, mention },
    body: { hidden },
  });
  if (result.status !== 200) {
    throw new ApiError(result.status, `Failed to update skill visibility (HTTP ${result.status})`);
  }
}

export async function fetchLandesverbandUsers(landesverbandId: string) {
  const client = getContractsClient();
  const result = await client.landesverbandAdmin.listUsers({ params: { landesverbandId } });
  if (result.status !== 200) {
    throw new ApiError(
      result.status,
      `Failed to fetch Landesverband members (HTTP ${result.status})`
    );
  }
  return result.body.data;
}

function assertOk(status: number, what: string): void {
  if (status !== 200) throw new ApiError(status, `${what} (HTTP ${status})`);
}

export async function fetchLandesverbandContent(landesverbandId: string) {
  const result = await getContractsClient().landesverbandAdmin.getContent({
    params: { landesverbandId },
  });
  if (result.status !== 200) {
    throw new ApiError(
      result.status,
      `Failed to fetch Landesverband content (HTTP ${result.status})`
    );
  }
  return result.body.data;
}

export async function updateLandesverbandSituation(
  landesverbandId: string,
  body: LandesverbandSituation
): Promise<void> {
  const result = await getContractsClient().landesverbandAdmin.updateSituation({
    params: { landesverbandId },
    body,
  });
  assertOk(result.status, 'Failed to update situation');
}

export async function replaceLandesverbandSpokespeople(
  landesverbandId: string,
  spokespeople: LandesverbandSpokespersonInput[]
): Promise<void> {
  const result = await getContractsClient().landesverbandAdmin.replaceSpokespeople({
    params: { landesverbandId },
    body: { spokespeople },
  });
  assertOk(result.status, 'Failed to update spokespeople');
}

export async function setLandesverbandRecipeNote(
  landesverbandId: string,
  mention: string,
  note: string | null,
  audience: LandesverbandAudience
): Promise<void> {
  const result = await getContractsClient().landesverbandAdmin.setRecipeNote({
    params: { landesverbandId, mention },
    body: { note, audience },
  });
  assertOk(result.status, 'Failed to update recipe note');
}

export async function fetchLandesverbandRecipeShares(landesverbandId: string) {
  const result = await getContractsClient().landesverbandAdmin.listRecipeShares({
    params: { landesverbandId },
  });
  if (result.status !== 200) {
    throw new ApiError(result.status, `Failed to fetch recipe shares (HTTP ${result.status})`);
  }
  return result.body.data;
}

export async function addLandesverbandRecipeShare(
  landesverbandId: string,
  textFormId: string,
  audience: LandesverbandAudience
): Promise<void> {
  const result = await getContractsClient().landesverbandAdmin.addRecipeShare({
    params: { landesverbandId },
    body: { textFormId, audience },
  });
  assertOk(result.status, 'Failed to share recipe');
}

export async function removeLandesverbandRecipeShare(
  landesverbandId: string,
  textFormId: string
): Promise<void> {
  const result = await getContractsClient().landesverbandAdmin.removeRecipeShare({
    params: { landesverbandId, textFormId },
  });
  assertOk(result.status, 'Failed to remove recipe share');
}

export async function fetchLandesverbandRecipeSections(landesverbandId: string, mention: string) {
  const result = await getContractsClient().landesverbandAdmin.listRecipeSections({
    params: { landesverbandId, mention },
  });
  if (result.status !== 200) {
    throw new ApiError(result.status, `Failed to fetch recipe sections (HTTP ${result.status})`);
  }
  return result.body.data;
}

export async function setLandesverbandRecipeSection(
  landesverbandId: string,
  mention: string,
  sectionKey: string,
  text: string | null
): Promise<void> {
  const result = await getContractsClient().landesverbandAdmin.setRecipeSection({
    params: { landesverbandId, mention, sectionKey },
    body: { text },
  });
  assertOk(result.status, 'Failed to update recipe section');
}

export async function fetchLandesverbandCategoryPriorities(landesverbandId: string) {
  const result = await getContractsClient().landesverbandAdmin.listCategoryPriorities({
    params: { landesverbandId },
  });
  if (result.status !== 200) {
    throw new ApiError(
      result.status,
      `Failed to fetch category priorities (HTTP ${result.status})`
    );
  }
  return result.body.data.categories;
}

export async function setLandesverbandCategoryPriority(
  landesverbandId: string,
  contentType: string,
  priority: NotebookSourcePriority
): Promise<void> {
  const result = await getContractsClient().landesverbandAdmin.setCategoryPriority({
    params: { landesverbandId, contentType },
    body: { priority },
  });
  assertOk(result.status, 'Failed to update category priority');
}
