import { SITE_CHATBOT_PROBLEM_MESSAGES, type ChatbotSummary } from '@gruenerator/contracts';

/**
 * The line under a Chatbot's name: why it does not answer, if it is on and cannot; otherwise
 * where it sits and how often it was asked today.
 */
export function chatbotRowValue(bot: ChatbotSummary): string {
  if (bot.enabled && bot.problem) return SITE_CHATBOT_PROBLEM_MESSAGES[bot.problem];
  const where = bot.site ? `Auf ${bot.site.title}` : 'Eigenständig';
  if (!bot.enabled) return `${where} · ausgeschaltet`;
  const questions = bot.questions_today === 1 ? '1 Frage' : `${bot.questions_today} Fragen`;
  return `${where} · ${questions} heute`;
}
