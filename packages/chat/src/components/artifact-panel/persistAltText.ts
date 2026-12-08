import { getContractsClient } from '@gruenerator/shared/api';

import { notifyError } from '../../lib/notify';
import { useAgentStore } from '../../stores/chatStore';
import { useSharepicAltStore } from '../../stores/sharepicAltStore';

/** `<version>:<slide>`: the key a confirmed alt text is kept under, on the variant and in the store. */
export const altTextKey = (version: number, slide: number) => `${version}:${slide}`;

/**
 * Remembers a confirmed alt text for the session and saves it onto the thread's
 * persisted variant, so a reload or a shared thread shows it (#6269). A failed
 * save keeps the text for the session and says so.
 */
export async function persistAltText(
  variantId: string,
  version: number,
  slide: number,
  text: string
): Promise<void> {
  useSharepicAltStore.getState().set(variantId, altTextKey(version, slide), text);
  const threadId = useAgentStore.getState().currentThreadId;
  if (!threadId) return;
  try {
    const res = await getContractsClient().threads.saveSharepicAltText({
      params: { threadId, variantId },
      body: { version, slide, text },
    });
    if (res.status === 200) return;
  } catch {
    // swallow-ok: reported below, the text stays for this session
  }
  notifyError('Der Alt-Text konnte nicht gespeichert werden. Er gilt nur bis zum Neuladen.');
}
