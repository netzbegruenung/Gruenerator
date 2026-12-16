import { AssistantRuntimeProvider } from '@assistant-ui/react-native';
import { useChatConfigStore, type GrueneratorAdapterConfig } from '@gruenerator/chat';
import { type ReactNode, useCallback, useEffect } from 'react';

import { readAdapterConfig, useMobileChatRuntime } from '../../../hooks/useMobileChatRuntime';

import { SITE_CREATOR_CALLBACKS } from './siteCreatorContext';

/** The web creator's agent (`SitesChat`), with the same tools switched off. */
export const SITE_CREATOR_AGENT_ID = 'gruenerator-universal';

/**
 * The site creator's chat: its own runtime on a thread created beforehand, asking with
 * `siteCreate` so the server hands the model the creator's tools and prompt — the app's
 * counterpart of `SiteCreatePanel`'s `getRequestContext` on the web.
 */
export function SiteCreatorChatProvider({
  threadId,
  children,
}: {
  threadId: string;
  children: ReactNode;
}) {
  const getConfig = useCallback((): GrueneratorAdapterConfig => {
    // Only the model choice carries over from the main chat; its notebook, recipe,
    // connector and role belong to that chat and would steer the creator astray.
    const { modelId, modelSelectionSource } = readAdapterConfig();
    return {
      agentId: SITE_CREATOR_AGENT_ID,
      modelId,
      ...(modelSelectionSource && { modelSelectionSource }),
      threadId,
      enabledTools: {
        search: false,
        web: false,
        examples: false,
        pressemitteilung_examples: false,
        research: false,
      },
      customEnabledTools: {},
    };
  }, [threadId]);

  useEffect(
    () =>
      useChatConfigStore.getState().registerContextProvider(threadId, () => ({ siteCreate: true })),
    [threadId]
  );

  const runtime = useMobileChatRuntime({ getConfig, callbacks: SITE_CREATOR_CALLBACKS });
  return <AssistantRuntimeProvider runtime={runtime}>{children}</AssistantRuntimeProvider>;
}
