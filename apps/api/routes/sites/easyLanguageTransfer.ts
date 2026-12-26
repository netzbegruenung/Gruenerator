import { type EasyLanguageTransfer } from '../../services/sites/languages/easyLanguage.js';
import { getPipelineAgent } from '../chat/agents/pipelines/index.js';
import { transferText } from '../chat/services/agentPipeline.js';

/** The checked chain the chat writes Leichte Sprache with, for the services to call. */
export const toEasyLanguage: EasyLanguageTransfer = (original, requestId) => {
  const pipeline = getPipelineAgent('gruenerator-leichte-sprache');
  if (!pipeline) throw new Error('Pipeline for Leichte Sprache missing');
  return transferText({ pipeline, original, requestId });
};
