import { useNavigate } from 'react-router-dom';

import { UnderlineTabs } from '../../../components/common/UnderlineTabs';

import { POLLS_PATH } from './paths';

const TABS = [
  { key: '/meetings', label: 'Aufnahmen' },
  { key: POLLS_PATH, label: 'Terminumfragen' },
];

/** The two halves of Meetings; each is a page of its own. */
export function MeetingsTabs({ current }: { current: string }) {
  const navigate = useNavigate();
  return (
    <UnderlineTabs
      tabs={TABS}
      value={current}
      onChange={(path) => void navigate(path)}
      className="mb-6 overflow-y-hidden [&>button]:min-h-11 [&>button]:pb-0 [&>button]:text-widget [&>button]:font-normal"
    />
  );
}
