import {
  defaultSiteChatbotSettings,
  type SitePage,
  siteBlocksOf,
  SITE_CHATBOT_LIMITS,
  SITE_CHATBOT_PROBLEM_MESSAGES,
} from '@gruenerator/contracts';
import { Button } from '@gruenerator/ui';
import { Link } from 'react-router-dom';

import { useDraft } from '../../../draft/SiteDraftContext';
import { useSite } from '../../../hooks/useSite';
import { useSiteChatbot } from '../../../hooks/useSiteChatbot';
import { useToast } from '../../../hooks/useToast';
import { useSitesPaths } from '../../../SitesContext';
import { handleApiError } from '../../../utils/errorHandler';
import { SectionHeading } from '../common/Field';

const HINT = 'm-0 text-sm text-grey-600 dark:text-grey-400';

/**
 * Suggested questions from the Website itself: the titles of its themes and key points. No
 * model: the owner adjusts them in the Chatbot settings.
 */
export function suggestionsFromPages(pages: readonly SitePage[]): string[] {
  const titles = siteBlocksOf(pages).flatMap((block) =>
    block.type === 'themes' || block.type === 'highlights'
      ? block.items.map((item) => item.title.trim())
      : []
  );
  return [...new Set(titles.filter(Boolean))]
    .slice(0, SITE_CHATBOT_LIMITS.suggestionsMax)
    .map((title) => `Worum geht es bei „${title}“?`);
}

/**
 * The block „Chat“: its texts are edited on the page. Here it says whether the Website's
 * Chatbot answers, sets one up in one click when there is none (the Website as its source), and
 * leads to its settings.
 */
export function ChatSectionEditor({ blockId: _blockId }: { blockId: string }) {
  const { site } = useSite();
  const paths = useSitesPaths();
  const toast = useToast();
  const pages = useDraft((d) => d.pages);
  const { data, available, isLoading, save, isBusy } = useSiteChatbot(site.id);
  if (isLoading) return null;

  const chatbot = data?.chatbot ?? null;
  const setUp = async () => {
    try {
      await save({
        ...defaultSiteChatbotSettings(site.site_title),
        suggestions: suggestionsFromPages(pages),
      });
      toast.success('Chatbot eingerichtet');
    } catch (err) {
      handleApiError(err, toast);
    }
  };

  return (
    <div className="grid gap-sm">
      <SectionHeading>Chat</SectionHeading>
      <p className={HINT}>
        Der Knopf öffnet den Chatbot deiner Website. Öffentlich erscheint der Baustein erst, wenn
        der Chatbot antwortet.
      </p>
      {!available ? (
        <p className={HINT}>Chatbots sind für dein Konto noch nicht freigeschaltet.</p>
      ) : !chatbot ? (
        <>
          <p className={HINT}>
            Diese Website hat noch keinen Chatbot. Eingerichtet antwortet er aus den Seiten und
            Artikeln deiner Website; Notebooks und feste Antworten kannst du danach ergänzen.
          </p>
          <Button type="button" disabled={isBusy} onClick={() => void setUp()}>
            Chatbot einrichten
          </Button>
        </>
      ) : (
        <>
          <p role="status" className="m-0 text-sm font-semibold text-foreground">
            {!chatbot.enabled
              ? 'Der Chatbot ist ausgeschaltet.'
              : chatbot.problem
                ? SITE_CHATBOT_PROBLEM_MESSAGES[chatbot.problem]
                : `„${chatbot.name}“ antwortet.`}
          </p>
          <Link to={paths.chatbot(chatbot.slug)} className="text-sm font-semibold underline">
            Chatbot einstellen und ausprobieren
          </Link>
        </>
      )}
    </div>
  );
}
