import { ChatbotsSection } from '@gruenerator/sites';

import { SitesProviderWeb } from './SitesProviderWeb';

/** The person's Chatbots, below the websites in the Workplace. */
export default function SiteChatbots() {
  return (
    <SitesProviderWeb>
      <ChatbotsSection />
    </SitesProviderWeb>
  );
}
