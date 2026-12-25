export const VIDEO_EDITOR_APP_PATH = '/videoeditor/app/';

/**
 * The editor app's URL. Only known parameters go through: `parteitagRede`
 * opens a party-conference speech (`ab`: at that second), `ki` (project id) and `v` (version) open a
 * KI-Schnitt as the editor's own project instead of the free one, and
 * `untertitel` (subtitler project id) opens a subtitled video with its
 * captions („Bearbeiten“ in Untertitel), `mediathek` (media id) a Mediathek
 * video as one clip, and `export=1` starts the editor's export once the
 * project is loaded („Herunterladen“ on a Studio card). `projekt`
 * is the server project's slug, taken from the route, never from the query.
 */
export function editorAppSrc(search: string, projectSlug: string | null): string {
  const from = new URLSearchParams(search);
  const to = new URLSearchParams();
  for (const key of ['parteitagRede', 'ki', 'v', 'untertitel', 'mediathek']) {
    const value = from.get(key);
    if (value) to.set(key, value);
  }
  const ab = Number(from.get('ab') ?? '');
  if (from.get('parteitagRede') && Number.isFinite(ab) && ab > 0) to.set('ab', String(ab));
  if (from.get('export') === '1') to.set('export', '1');
  if (projectSlug) to.set('projekt', projectSlug);
  const query = to.toString();
  return query ? `${VIDEO_EDITOR_APP_PATH}?${query}` : VIDEO_EDITOR_APP_PATH;
}
