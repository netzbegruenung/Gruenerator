import { memo } from 'react';

import ChatInner from './ChatInner';

import type React from 'react';

const CreatorSection: React.FC = memo(() => (
  <div className="w-full flex flex-col gap-sm">
    <ChatInner />
  </div>
));

CreatorSection.displayName = 'CreatorSection';

export default CreatorSection;
