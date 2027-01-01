import { useChatConfigStore } from '../../stores/chatConfigStore';

/** Keep the object URL alive long enough for the viewer to load it — revoking
 *  right after navigation blanks the freshly opened tab. */
const OBJECT_URL_TTL_MS = 60_000;

/** PDF assets are AUTHENTICATED endpoints (cookies on web, Bearer on desktop),
 *  so the bytes go through the injected config fetch → blob; a plain <a href>
 *  carries no Bearer and fails on desktop. The blob then opens in a NEW TAB
 *  rather than downloading: the server sends `Content-Disposition: inline`, so
 *  the browser's PDF viewer renders it and offers its own download. Assets
 *  expire after 90 days → resolves `false`.
 *
 *  Call it synchronously from the click: the tab is opened on the click itself
 *  (a window.open AFTER an await is no longer user-initiated and gets
 *  popup-blocked). Deliberately WITHOUT 'noopener' — that would make
 *  window.open return null, and we need the handle to navigate it once the
 *  blob is ready (opener is cleared below). */
export async function openPdfInNewTab(url: string): Promise<boolean> {
  const tab = window.open('', '_blank');
  try {
    const { fetch: configFetch } = useChatConfigStore.getState();
    const response = await configFetch(url, { method: 'GET' });
    if (!response.ok) {
      tab?.close();
      return false;
    }
    const blobUrl = URL.createObjectURL(await response.blob());
    if (tab) {
      tab.opener = null;
      tab.location.href = blobUrl;
    } else {
      // Blocked despite the synchronous open — best effort.
      window.open(blobUrl, '_blank', 'noopener,noreferrer');
    }
    setTimeout(() => URL.revokeObjectURL(blobUrl), OBJECT_URL_TTL_MS);
    return true;
  } catch {
    tab?.close();
    return false;
  }
}
