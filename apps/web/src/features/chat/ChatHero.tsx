import { RecipeStarters } from '@gruenerator/chat';

import ChatInner from '../workplace/components/ChatInner';
import WorkplaceGreeting from '../workplace/components/WorkplaceGreeting';

import { TemporaryChatBanner, TemporaryChatToggle } from './TemporaryChat';

// /chat can load without the workplace chunk, so pull the sunrise styles here too.
import '../workplace/workplace-sunrise.css';

// The /chat empty state, mirroring the Workplace chat tab (greeting + pill
// composer) — without the workplace tour button, whose driver.js steps target
// elements that only exist on /workplace.
interface ChatHeroProps {
  projectName?: string | null;
}

const ChatHero = ({ projectName }: ChatHeroProps = {}) => {
  return (
    <div className="mx-auto w-full max-w-5xl px-4">
      <WorkplaceGreeting projectName={projectName} />

      <div className="max-w-3xl mx-auto">
        <TemporaryChatBanner className="mb-2" />
        <ChatInner />
        {/* Rezepte unter dem Composer; der Composer in ChatInner hört auf requestMention. */}
        <div className="flex justify-center">
          <RecipeStarters limit={5} layout="row" />
        </div>
        <div className="mt-2 flex justify-center">
          <TemporaryChatToggle />
        </div>
      </div>
    </div>
  );
};

export default ChatHero;
