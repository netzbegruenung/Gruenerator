'use client';

import { useAuiState } from '@assistant-ui/react';

import { lastSharepicToolCallId } from '../../lib/sharepicPlacement';
import { SharepicBloom } from '../message-parts/SharepicBloom';
import { SharepicVariantStack } from '../message-parts/SharepicVariantStack';
import { ToolCallUI } from '../ToolCallUI';

import type { ChatMessageMetadata } from '../../types/messageMetadata';

/**
 * The `sharepic` tool call draws the sharepic where it stands in the turn: the
 * bloom while it is drafted, then the picture. In document order, so the
 * sentence the model writes before the call sits above it, as in ChatGPT.
 *
 * The variants come from the message (`custom.sharepicData`, the latest
 * sharepic of the turn), so only the LAST sharepic call shows them — two
 * calls would otherwise draw the same picture twice.
 */
export function SharepicToolRender({
  toolCallId,
  args,
  result,
}: {
  toolCallId: string;
  args: Record<string, unknown>;
  result: unknown;
}) {
  const messageId = useAuiState((s) => s.message.id);
  const isLast = useAuiState(
    (s) => lastSharepicToolCallId(s.message.parts as ReadonlyArray<{ type: string }>) === toolCallId
  );
  const data = useAuiState(
    (s) => (s.message.metadata?.custom as ChatMessageMetadata | undefined)?.sharepicData
  );
  const isRunning = useAuiState((s) => s.message.status?.type === 'running');

  const error =
    result != null && typeof result === 'object' && 'error' in result
      ? (result as { error?: unknown }).error
      : null;
  if (typeof error === 'string' && error.length > 0) {
    return <ToolCallUI toolName="sharepic" args={args} state="result" result={result} />;
  }

  if (!isLast) return null;
  if (data?.variants?.length) {
    return <SharepicVariantStack data={data} bloomAnchor={messageId} />;
  }
  if (result == null || isRunning) {
    return (
      <SharepicBloom
        anchor={messageId}
        className="mb-3 aspect-[4/5] w-[min(100%,300px)] rounded-2xl"
      />
    );
  }
  return null;
}
