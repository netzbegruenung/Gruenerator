/**
 * KI-Schnitt calls from the page: queries, mutations and the upload of new
 * material. Errors carry the API's sentence for the person (every non-2xx body
 * of videoAiContract is `{ error }`).
 */
import {
  VIDEO_AI_ACTIVE_STATUSES,
  type ApplyVideoAiOpsBody,
  type ChooseVideoAiThemesBody,
  type CreateVideoAiProjectBody,
  type ReviseVideoAiBody,
  type SetVideoAiChangeBody,
  type VideoAiInput,
  type VideoAiInputRole,
  type VideoAiProjectDto,
  type VideoAiRenderDto,
  type VideoAiStatus,
} from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { uploadMedia } from '@gruenerator/shared/media-library';
import { queryOptions } from '@tanstack/react-query';

import { resolveApiAssetUrl } from '@/utils/platform';
import { uploadToMediathekResumable } from '@/utils/resumableMediaUpload';

const apiBase = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '/api';

export const projectsQueryKey = ['video-ai-projects'] as const;
export const projectQueryKey = (ref: string) => ['video-ai-projects', ref] as const;

const ACTIVE: readonly VideoAiStatus[] = VIDEO_AI_ACTIVE_STATUSES;
export const isActive = (status: VideoAiStatus | null | undefined): boolean =>
  status !== null && status !== undefined && ACTIVE.includes(status);

/** A server render that is still waiting or running (the page polls while one is). */
export const isRenderRunning = (render: Pick<VideoAiRenderDto, 'status'> | null | undefined) =>
  render?.status === 'queued' || render?.status === 'rendering';

export const projectHasRunningRender = (project: VideoAiProjectDto | null | undefined) =>
  project?.renders?.some(isRenderRunning) ?? false;

export const STATUS_LABEL: Record<VideoAiStatus, string> = {
  queued: 'Wartet auf den Start',
  analyzing: 'Material wird gesichtet und transkribiert',
  cutting: 'Die KI wählt die Sätze',
  designing: 'Die KI gestaltet Untertitel und Einblendungen',
  ready: 'Fertig',
  failed: 'Fehlgeschlagen',
  cancelled: 'Abgebrochen',
};

function fail(body: unknown, fallback: string): never {
  const message =
    typeof body === 'object' && body !== null && 'error' in body && typeof body.error === 'string'
      ? body.error
      : fallback;
  throw new Error(message);
}

const client = () => getContractsClient().videoAi;

export async function listProjects() {
  const res = await client().list();
  if (res.status === 200) return res.body.projects;
  fail(res.body, 'Die KI-Schnitte konnten nicht geladen werden.');
}

export async function getProject(ref: string): Promise<VideoAiProjectDto | null> {
  const res = await client().get({ params: { ref } });
  if (res.status === 200) return res.body;
  if (res.status === 404) return null;
  fail(res.body, 'Der KI-Schnitt konnte nicht geladen werden.');
}

export async function createProject(body: CreateVideoAiProjectBody) {
  const res = await client().create({ body });
  if (res.status === 202) return res.body;
  fail(res.body, 'Der KI-Schnitt konnte nicht gestartet werden.');
}

export async function chooseThemes(id: string, body: ChooseVideoAiThemesBody) {
  const res = await client().chooseThemes({ params: { id }, body });
  if (res.status === 202) return res.body;
  fail(res.body, 'Der Schnitt konnte nicht gestartet werden.');
}

export async function addMaterial(id: string, inputs: VideoAiInput[]) {
  const res = await client().addMaterial({ params: { id }, body: { inputs } });
  if (res.status === 202) return res.body;
  fail(res.body, 'Die Dateien ließen sich nicht dazugeben.');
}

export async function cutHighlight(id: string, highlightId: string) {
  const res = await client().cutHighlight({ params: { id, highlightId } });
  if (res.status === 200) return res.body;
  if (res.status === 409) {
    fail(
      res.body,
      'Gerade läuft schon ein anderer KI-Schnitt. Warte, bis er fertig ist, und versuch es dann noch einmal.'
    );
  }
  if (res.status === 404) fail(res.body, 'Diesen Vorschlag gibt es nicht mehr.');
  fail(res.body, 'Der Clip konnte nicht geschnitten werden.');
}

export async function dismissHighlight(id: string, highlightId: string, dismissed: boolean) {
  const res = await client().dismissHighlight({ params: { id, highlightId }, body: { dismissed } });
  if (res.status === 200) return res.body;
  fail(res.body, 'Diesen Vorschlag gibt es nicht mehr.');
}

export async function applyOps(id: string, body: ApplyVideoAiOpsBody) {
  const res = await client().applyOps({ params: { id }, body });
  if (res.status === 200) return res.body;
  fail(res.body, 'Die Änderung hat nicht geklappt.');
}

export async function revise(id: string, body: ReviseVideoAiBody) {
  const res = await client().revise({ params: { id }, body });
  if (res.status === 200) return res.body;
  fail(res.body, 'Die Korrektur hat nicht geklappt.');
}

export async function setChange(id: string, changeId: string, body: SetVideoAiChangeBody) {
  const res = await client().setChange({ params: { id, changeId }, body });
  if (res.status === 200) return res.body;
  fail(res.body, 'Die Änderung ließ sich nicht zurücknehmen.');
}

export async function selectVersion(id: string, version: number) {
  const res = await client().selectVersion({ params: { id, version } });
  if (res.status === 200) return res.body;
  fail(res.body, 'Diese Version lässt sich nicht wählen.');
}

export async function handOff(id: string) {
  const res = await client().handOff({ params: { id } });
  if (res.status === 200) return res.body;
  fail(res.body, 'Die Übergabe an den Editor hat nicht geklappt.');
}

export async function createRender(id: string, version: number) {
  const res = await client().createRender({ params: { id }, body: { version } });
  if (res.status === 202) return res.body;
  fail(res.body, 'Das fertige Video konnte nicht gestartet werden.');
}

export async function getTimeline(id: string, version: number) {
  const res = await client().timeline({ params: { id }, query: { version } });
  if (res.status === 200) return res.body;
  fail(res.body, 'Der Zeitplan konnte nicht geladen werden.');
}

/** A version's timeline never changes, so it is fetched once. */
export const timelineQuery = (projectId: string, version: number) =>
  queryOptions({
    queryKey: ['video-ai-timeline', projectId, version],
    queryFn: () => getTimeline(projectId, version),
    retry: false,
    staleTime: Infinity,
  });

export async function retryProject(id: string) {
  const res = await client().retry({ params: { id } });
  if (res.status === 202) return res.body;
  fail(res.body, 'Der KI-Schnitt konnte nicht noch einmal gestartet werden.');
}

export async function renameProject(id: string, title: string) {
  const res = await client().rename({ params: { id }, body: { title } });
  if (res.status === 200) return res.body;
  fail(res.body, 'Der Titel konnte nicht gespeichert werden.');
}

export async function cancelProject(id: string) {
  const res = await client().cancel({ params: { id } });
  if (res.status === 200) return;
  fail(res.body, 'Der KI-Schnitt ließ sich nicht abbrechen.');
}

export async function removeProject(id: string) {
  const res = await client().remove({ params: { id } });
  if (res.status === 200) return;
  fail(res.body, 'Der KI-Schnitt ließ sich nicht löschen.');
}

/** The picture of a sentence (`c1.s3`) or a clip (`c1`). */
export const stillUrl = (projectId: string, ref: string) =>
  resolveApiAssetUrl(`${apiBase}/video-ai/projects/${projectId}/stills/${ref}`);

// --- new material ----------------------------------------------------------

/** The multipart Mediathek upload stops at 50 MB and takes no audio. */
const MULTIPART_MAX_BYTES = 50 * 1024 * 1024;

export interface UploadedMaterial {
  mediaId: string;
  mediaType: 'video' | 'image' | 'audio';
  title: string;
  durationSeconds: number | null;
}

export async function uploadMaterial(
  file: File,
  onProgress: (percent: number) => void
): Promise<UploadedMaterial> {
  if (file.type.startsWith('image/')) {
    if (file.size > MULTIPART_MAX_BYTES) throw new Error(`„${file.name}“ ist größer als 50 MB.`);
    const res = await uploadMedia(file, { title: file.name, onProgress });
    if (!res.success || !res.data)
      throw new Error(`„${file.name}“ konnte nicht hochgeladen werden.`);
    return { mediaId: res.data.id, mediaType: 'image', title: file.name, durationSeconds: null };
  }
  return uploadToMediathekResumable(file, { title: file.name, onProgress });
}

export function defaultRole(mediaType: UploadedMaterial['mediaType']): VideoAiInputRole {
  return mediaType === 'video' ? 'footage' : mediaType === 'audio' ? 'audio' : 'image';
}
