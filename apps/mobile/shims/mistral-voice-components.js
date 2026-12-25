// Stand-in for `@mistralai/mistralai/models/components/index.js` when imported
// by the SDK's voice agent (see metro.config.js). The voice agent needs a dozen
// schemas, but the barrel re-exports every model of the SDK (~1.25 MB of
// source) and Metro cannot tree-shake. The single files import their siblings
// directly, never the barrel.
export {
  HangUpTool$inboundSchema,
  HangUpTool$outboundSchema,
} from '@mistralai/mistralai/models/components/hanguptool.js';
export {
  TransferCallTool$inboundSchema,
  TransferCallTool$outboundSchema,
} from '@mistralai/mistralai/models/components/transfercalltool.js';
export {
  VoiceAgentCustomConnector$inboundSchema,
  VoiceAgentCustomConnector$outboundSchema,
} from '@mistralai/mistralai/models/components/voiceagentcustomconnector.js';
export {
  VoiceAgentDocumentLibraryTool$inboundSchema,
  VoiceAgentDocumentLibraryTool$outboundSchema,
} from '@mistralai/mistralai/models/components/voiceagentdocumentlibrarytool.js';
export { VoiceAgentFunctionTool$inboundSchema } from '@mistralai/mistralai/models/components/voiceagentfunctiontool.js';
export { VoiceAgentFunctionToolRequest$outboundSchema } from '@mistralai/mistralai/models/components/voiceagentfunctiontoolrequest.js';
export {
  VoiceAgentWebSearchTool$inboundSchema,
  VoiceAgentWebSearchTool$outboundSchema,
} from '@mistralai/mistralai/models/components/voiceagentwebsearchtool.js';
export { VoiceAgentToolCallStartedEvent$inboundSchema } from '@mistralai/mistralai/models/components/voiceagenttoolcallstartedevent.js';
export { VoiceAgentToolCallEndedEvent$inboundSchema } from '@mistralai/mistralai/models/components/voiceagenttoolcallendedevent.js';
export { VoiceAgentErrorEvent$inboundSchema } from '@mistralai/mistralai/models/components/voiceagenterrorevent.js';
export { VoiceAgentTranscriptEvent$inboundSchema } from '@mistralai/mistralai/models/components/voiceagenttranscriptevent.js';
export { VoiceAgentStateChangedEvent$inboundSchema } from '@mistralai/mistralai/models/components/voiceagentstatechangedevent.js';
