import { SectionHeader, Button } from '@gruenerator/ui';
import { FiPlus } from 'react-icons/fi';
import { useNavigate } from 'react-router-dom';

import { useChatbots } from '../hooks/useChatbots';
import { useToast } from '../hooks/useToast';
import { FROM_OVERVIEW_STATE, useSitesPaths } from '../SitesContext';
import { handleApiError } from '../utils/errorHandler';

import { ChatbotTile } from './ChatbotTile';

const GRID = 'grid grid-cols-1 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(260px,1fr))] sm:gap-4';

/** The Chatbots of the overview; left out entirely while they are not open to the person. */
export function ChatbotsSection() {
  const { data, create, isCreating } = useChatbots();
  const navigate = useNavigate();
  const paths = useSitesPaths();
  const toast = useToast();
  if (!data) return null;

  const full = data.chatbots.length >= data.limit;
  const add = async () => {
    try {
      const body = await create(undefined);
      const slug = body.chatbot?.slug;
      if (slug) void navigate(paths.chatbot(slug), { state: FROM_OVERVIEW_STATE });
    } catch (err) {
      handleApiError(err, toast);
    }
  };

  return (
    <section aria-label="Chatbots" className="mt-12">
      <SectionHeader
        title="Chatbots"
        actions={
          <div className="flex items-center gap-xs">
            <span className="text-sm text-grey-600 dark:text-grey-400">
              {data.chatbots.length} von {data.limit}
            </span>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Neuer Chatbot"
              title={full ? 'Höchstzahl erreicht' : 'Neuer Chatbot'}
              disabled={full || isCreating}
              onClick={() => void add()}
            >
              <FiPlus aria-hidden className="size-[18px]" />
            </Button>
          </div>
        }
      />
      {data.chatbots.length === 0 ? (
        <div className="grid justify-items-start gap-sm">
          <p className="m-0 text-grey-600 dark:text-grey-400">
            Ein Chatbot beantwortet Fragen aus deinen Notebooks, auch ohne Website, etwa per iframe.
          </p>
          <Button variant="outline" disabled={isCreating} onClick={() => void add()}>
            Chatbot anlegen
          </Button>
        </div>
      ) : (
        <ul className={`m-0 list-none p-0 ${GRID}`}>
          {data.chatbots.map((chatbot) => (
            <li key={chatbot.id}>
              <ChatbotTile chatbot={chatbot} href={paths.chatbot(chatbot.slug)} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
