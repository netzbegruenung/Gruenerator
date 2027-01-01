/**
 * Carries a connected server's question (MCP elicitation) to the person and the
 * answer back, while the tool call that asked stays open.
 *
 * Deliberately NOT a suspend stage like the approval or `ask_human` pause: those
 * end the turn and close its MCP connections, and the server's call cannot be
 * resumed on a new one. So the turn waits, for a bounded time, and every clock
 * over it stands still meanwhile (`PersonWait`).
 */
import { randomUUID } from 'node:crypto';

import { type McpElicitation, type McpElicitationOutcome } from '@gruenerator/contracts';
import { type ElicitRequestParams, type ElicitResult } from '@modelcontextprotocol/sdk/types.js';

import { type PersonWait } from '../../../services/chat/personWait.js';
import {
  MAX_MESSAGE_CHARS,
  safeElicitationUrl,
  toElicitationForm,
} from '../../../services/mcp/elicitationForm.js';
import { elicitationStore } from '../../../services/mcp/elicitationStore.js';
import { type McpElicitationHandler } from '../../../services/mcp/UserMCPClient.js';
import { createLogger } from '../../../utils/logger.js';

import { startStepHeartbeat, type SSEWriter } from './sseHelpers.js';

const log = createLogger('McpElicitation');

/** Per question. `ThreadRunLease.extend` covers one such wait on top of its TTL. */
export const ELICITATION_WAIT_MS = 3 * 60_000;
/** Per turn: a server that keeps asking must not hold the chat open. */
const MAX_TURN_WAIT_MS = 6 * 60_000;
const MAX_QUESTIONS_PER_TURN = 5;
const POLL_MS = 700;

const CANCEL: ElicitResult = { action: 'cancel' };
const DECLINE: ElicitResult = { action: 'decline' };

function toQuestion(
  params: ElicitRequestParams,
  serverName: string,
  timeoutMs: number
): McpElicitation | 'secret' | 'unusable' {
  const base = {
    elicitationId: randomUUID(),
    serverName,
    message: params.message.slice(0, MAX_MESSAGE_CHARS),
    timeoutSeconds: Math.round(timeoutMs / 1_000),
  };
  if (params.mode === 'url') {
    const url = safeElicitationUrl(params.url);
    return url ? { ...base, mode: 'url', url } : 'unusable';
  }
  const form = toElicitationForm(params);
  if (!form.ok) return form.reason === 'secret' ? 'secret' : 'unusable';
  return { ...base, mode: 'form', fields: form.fields };
}

function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const done = (): void => {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener('abort', done, { once: true });
  });
}

/**
 * Null when nobody can be asked: a headless run, or a client that does not draw
 * the card. The connection then declares no elicitation at all, and the server
 * falls back to whatever it does without.
 */
export function createMcpElicitationBroker(params: {
  sse: SSEWriter;
  userId: string;
  /** Stop button and turn ceiling. */
  turnSignal?: AbortSignal | null;
}): McpElicitationHandler | null {
  const { sse, userId, turnSignal } = params;
  if (!sse.rendersElicitation) return null;
  const wait: PersonWait = sse.personWait;
  let asked = 0;

  const waitForAnswer = async (
    question: McpElicitation,
    timeoutMs: number,
    signal: AbortSignal
  ): Promise<{ outcome: McpElicitationOutcome; result: ElicitResult }> => {
    const id = question.elicitationId;
    const read = async () => {
      const answer = await elicitationStore.take(id);
      if (!answer) return null;
      const result: ElicitResult =
        answer.action === 'accept' && question.mode === 'form'
          ? { action: 'accept', content: answer.content ?? {} }
          : { action: answer.action };
      return { outcome: answer.action, result };
    };
    const deadline = Date.now() + timeoutMs;
    while (!signal.aborted && !sse.isEnded() && Date.now() < deadline) {
      await pause(Math.min(POLL_MS, Math.max(deadline - Date.now(), 1)), signal);
      // A single failed read is not an answer; the next poll asks again.
      const answered = await read().catch((err: unknown) => {
        log.warn(`[McpElicitation] ${id} unreadable:`, err);
        return null;
      });
      if (answered) return answered;
    }
    // An answer that arrived with the deadline still counts.
    if (!(await elicitationStore.close(id))) {
      const late = await read();
      if (late) return late;
    }
    return { outcome: signal.aborted || sse.isEnded() ? 'cancel' : 'timeout', result: CANCEL };
  };

  return {
    wait,
    async ask(request, { serverName, signal }) {
      const timeoutMs = Math.min(ELICITATION_WAIT_MS, MAX_TURN_WAIT_MS - wait.waitedMs());
      if (asked >= MAX_QUESTIONS_PER_TURN || timeoutMs < 10_000) {
        log.warn(`[McpElicitation] "${serverName}" asked too often in one turn; cancelled`);
        return CANCEL;
      }
      asked++;
      const question = toQuestion(request, serverName, timeoutMs);
      if (typeof question === 'string') {
        log.warn(`[McpElicitation] question of "${serverName}" refused: ${question}`);
        return DECLINE;
      }
      const id = question.elicitationId;
      try {
        await elicitationStore.open(userId, question, timeoutMs + 5_000);
      } catch (err) {
        log.warn(`[McpElicitation] "${serverName}" could not be asked:`, err);
        return CANCEL;
      }

      const signals = [signal, turnSignal].filter((s): s is AbortSignal => s != null);
      const endWait = wait.begin();
      const step = {
        stepId: `elicitation:${id}`,
        toolName: 'mcp_elicitation',
        title: `${serverName} wartet auf deine Antwort…`,
      };
      sse.send('mcp_elicitation', question);
      sse.send('progress_step', { ...step, status: 'in_progress' });
      // Keeps the otherwise silent stream open at every proxy.
      const stopHeartbeat = startStepHeartbeat(sse, { ...step, status: 'in_progress' });
      let outcome: McpElicitationOutcome = 'cancel';
      try {
        const answered = await waitForAnswer(question, timeoutMs, AbortSignal.any(signals));
        outcome = answered.outcome;
        return answered.result;
      } catch (err) {
        log.warn(`[McpElicitation] wait for ${id} failed:`, err);
        return CANCEL;
      } finally {
        endWait();
        stopHeartbeat();
        log.info(`[McpElicitation] "${serverName}" ${question.mode} → ${outcome}`);
        if (!sse.isEnded()) {
          sse.send('progress_step', { ...step, status: 'completed' });
          sse.send('mcp_elicitation_resolved', { elicitationId: id, outcome });
        }
      }
    },
  };
}
