import { SITE_CHATBOT_LIMITS, type PublicSiteChatbotTurn } from '@gruenerator/contracts';

interface WireMessage {
  role?: unknown;
  content?: unknown;
}

/**
 * The earlier turns of a visitor's conversation for a site Chatbot (#6811): the last
 * `historyPairsMax` question/answer pairs from the messages the notebook adapter posts, each text
 * cut to the server's limit. Only text travels (no sources); an unanswered or empty turn is
 * skipped. The server validates all of it again and stores none of it.
 */
export function toChatbotHistory(prior: readonly WireMessage[]): PublicSiteChatbotTurn[] {
  const turns: PublicSiteChatbotTurn[] = [];
  for (let i = 0; i + 1 < prior.length; i++) {
    const asked = prior[i];
    const answered = prior[i + 1];
    if (asked?.role !== 'user' || answered?.role !== 'assistant') continue;
    if (typeof asked.content !== 'string' || typeof answered.content !== 'string') continue;
    const question = asked.content.trim().slice(0, SITE_CHATBOT_LIMITS.historyQuestionMaxChars);
    const answer = answered.content.trim().slice(0, SITE_CHATBOT_LIMITS.historyAnswerMaxChars);
    if (question && answer) turns.push({ question: question.trim(), answer: answer.trim() });
  }
  return turns.slice(-SITE_CHATBOT_LIMITS.historyPairsMax);
}
