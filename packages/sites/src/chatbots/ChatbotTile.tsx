import { type ChatbotSummary, SITE_CHATBOT_PROBLEM_MESSAGES } from '@gruenerator/contracts';
import { FiCheck } from 'react-icons/fi';
import { Link } from 'react-router-dom';

import { FROM_OVERVIEW_STATE } from '../SitesContext';

/** „grsites.de/bot/<slug>“ without the scheme, as it is read aloud and typed. */
export function shortUrl(url: string | null): string | null {
  return url ? url.replace(/^https?:\/\//, '') : null;
}

function Status({ chatbot }: { chatbot: ChatbotSummary }) {
  if (!chatbot.enabled) {
    return <span className="text-grey-600 dark:text-grey-400">Aus</span>;
  }
  if (chatbot.problem) {
    return (
      <span className="font-semibold text-red-700 dark:text-red-400">
        {SITE_CHATBOT_PROBLEM_MESSAGES[chatbot.problem]}
      </span>
    );
  }
  return (
    <span className="flex items-center gap-1 font-semibold text-primary-600 dark:text-primary-400">
      <FiCheck aria-hidden="true" className="size-4" />
      Antwortet
    </span>
  );
}

export function ChatbotTile({ chatbot, href }: { chatbot: ChatbotSummary; href: string }) {
  const url = shortUrl(chatbot.url);
  return (
    <Link
      to={href}
      state={FROM_OVERVIEW_STATE}
      className="grid min-h-11 gap-xs rounded-2xl border border-grey-200 bg-background p-md no-underline transition-colors hover:bg-hover-alt focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:outline-none dark:border-grey-700"
    >
      <span className="font-semibold text-foreground [overflow-wrap:anywhere]">{chatbot.name}</span>
      {url && (
        <span className="text-sm text-grey-600 [overflow-wrap:anywhere] dark:text-grey-400">
          {url}
        </span>
      )}
      <span className="text-sm">
        <Status chatbot={chatbot} />
      </span>
      <span className="text-sm text-grey-600 dark:text-grey-400">
        {chatbot.site ? `Website: ${chatbot.site.title} · ` : ''}Heute {chatbot.questions_today}{' '}
        {chatbot.questions_today === 1 ? 'Frage' : 'Fragen'}
      </span>
    </Link>
  );
}
