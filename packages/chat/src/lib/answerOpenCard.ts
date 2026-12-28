import { notifyWarning } from './notify';
import { isApprovalDecided, REJECT_REASON_MAX_LENGTH } from './toolApproval';

import type { useAui } from '@assistant-ui/react';

/**
 * Takes the draft as the answer to the card the turn is waiting on.
 *
 * While a clarification or an approval is open, the adapter refuses every new
 * run, so a message sent beside the card was shown for a moment and lost. Typed
 * text answers a clarification; for an approval it is a rejection with a
 * reason, never a consent: that takes the button.
 *
 * `true` when there was such a card: the caller must not send. The draft stays
 * where the card cannot carry it.
 */
export function answerOpenCard(aui: ReturnType<typeof useAui>): boolean {
  const message = aui.thread.getState().messages.at(-1);
  if (message?.role !== 'assistant' || message.status?.type !== 'requires-action') return false;

  const part = (toolCallId: string) => aui.thread.message({ id: message.id }).part({ toolCallId });
  const calls = message.content.filter((p) => p.type === 'tool-call');
  const question = calls.find((p) => p.toolName === 'ask_human' && p.result === undefined);
  const approvals = calls.filter((p) => p.approval && !isApprovalDecided(p.approval));
  if (!question && approvals.length === 0) return false;

  const { text, attachments } = aui.composer.getState();
  const answer = text.trim();
  if (!answer) return true;
  if (attachments.length > 0) {
    notifyWarning('Zuerst die offene Karte beantworten', 'Anhänge kannst du danach senden.');
    return true;
  }
  if (!question && answer.length > REJECT_REASON_MAX_LENGTH) {
    notifyWarning('Zuerst die offene Karte beantworten', 'Deine Nachricht bleibt im Eingabefeld.');
    return true;
  }

  // `send` und `return` halten den gespeicherten Entwurf des Threads mit.
  aui.composer.setText('', { origin: 'send' });
  if (question) {
    part(question.toolCallId).addToolResult(answer);
    return true;
  }
  for (const { toolCallId } of approvals) {
    part(toolCallId)
      .respondToToolApproval({ approved: false, optionId: 'reject-once', reason: answer })
      .catch(() => aui.composer.setText(answer, { origin: 'return' }));
  }
  return true;
}
