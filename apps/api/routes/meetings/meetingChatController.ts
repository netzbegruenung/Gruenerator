/**
 * Chat about one meeting as an SSE stream, in the events the notebook chat
 * already reads. Consent, admin gate and limits sit in routes.ts.
 */
import { MEETING_QUESTION_MAX, meetingChatBodySchema } from '@gruenerator/contracts';
import { Router, type Response } from 'express';
import { type z } from 'zod';

import { type TypedRequest, validateBody } from '../../middleware/validateBody.js';
import {
  answerMeetingQuestion,
  loadRecentTurns,
  saveTurn,
} from '../../services/meetings/meetingChat.js';
import { getMeetingForWork } from '../../services/meetings/meetingRepository.js';
import { createLogger } from '../../utils/logger.js';
import { createSSEStream, sseInternalError } from '../chat/services/sseHelpers.js';

import { MEETING_GONE } from './meetingGone.js';

const log = createLogger('meetingChat');
const router = Router();

router.post(
  '/:id/chat/stream',
  validateBody(meetingChatBodySchema),
  async (req: TypedRequest<z.infer<typeof meetingChatBodySchema>>, res: Response) => {
    const user = req.user;
    const meetingId = String(req.params.id);
    const question = req.body.messages.at(-1)?.content.trim() ?? '';
    if (!user?.id) return res.status(401).json({ error: 'Authentication required' });
    if (!question || question.length > MEETING_QUESTION_MAX) {
      return res
        .status(400)
        .json({ error: `Die Frage darf höchstens ${MEETING_QUESTION_MAX} Zeichen haben.` });
    }
    const meeting = await getMeetingForWork(meetingId, user.id);
    if (!meeting) return res.status(404).json({ error: MEETING_GONE });

    const left = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) left.abort();
    });
    const sse = createSSEStream(res);
    try {
      sse.send('response_start', { message: 'Schreibe Antwort...' });
      const answer = await answerMeetingQuestion(
        {
          meeting: meeting.row,
          askerName: user.display_name || null,
          history: await loadRecentTurns(meetingId, user.id),
          question,
        },
        (text) => sse.send('text_delta', { text }),
        left.signal
      );
      if (left.signal.aborted) return;
      await saveTurn(meetingId, user.id, question, answer);
      sse.send('completion', { answer, citations: [] });
      sse.end();
    } catch (error) {
      if (left.signal.aborted) return;
      log.warn(`Meeting ${meetingId}: no answer (${(error as Error).message})`);
      sseInternalError(sse, error);
    }
  }
);

export default router;
