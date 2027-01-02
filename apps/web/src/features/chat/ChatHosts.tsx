import SharepicQualityConsentDialog from '../sharepic-quality/SharepicQualityConsentDialog';
import { useSharepicQualityPrompt } from '../sharepic-quality/sharepicQualityPrompt';

import { ArtifactShareBridge } from './ArtifactShareBridge';
import { ChatPdfLetterheadExportHost } from './ChatPdfLetterheadExport';
import { ChatSourceReaderHost } from './ChatSourceReader';

/**
 * The dialogs a chat message can open. They belong to the whole app, because a
 * chat can sit on any page, but nothing needs them before there is a message:
 * one chunk, loaded after the first screen (#5891).
 */
export default function ChatHosts() {
  const consentOpen = useSharepicQualityPrompt((s) => s.open);
  return (
    <>
      <ChatPdfLetterheadExportHost />
      <ChatSourceReaderHost />
      <ArtifactShareBridge />
      {consentOpen && <SharepicQualityConsentDialog />}
    </>
  );
}
