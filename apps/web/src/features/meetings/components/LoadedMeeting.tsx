import { type Meeting } from '@gruenerator/contracts';
import { ApiError } from '@gruenerator/shared/api';
import { extractSlugSuffix } from '@gruenerator/shared/utils';
import { Button, WidgetNote } from '@gruenerator/ui';
import { type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';

import { isEmbedded } from '../../../utils/platform';
import { messageOf, useMeeting } from '../useMeetings';

import { quietButton } from './buttons';

const PAGE = 'page-surface min-h-dvh bg-background';

function Message({ children }: { children: ReactNode }) {
  return (
    <div className={`${PAGE} grid place-content-center justify-items-center gap-4 p-6 text-center`}>
      {children}
    </div>
  );
}

/** Loads the meeting of the address, or says why there is none to see. */
export function LoadedMeeting({ children }: { children: (meeting: Meeting) => ReactNode }) {
  const { slug = '' } = useParams();
  const { data: meeting, error, refetch } = useMeeting(extractSlugSuffix(slug) ?? slug);
  const status = error instanceof ApiError ? error.status : null;
  // In the app the list is a native screen under this page.
  const toList = !isEmbedded() && (
    <Link to="/meetings" className="font-bold text-primary-700 underline dark:text-primary-200">
      Zu allen Meetings
    </Link>
  );

  // Also with a meeting on screen: it was deleted or is no longer shared.
  if (status === 404 || status === 409) {
    return (
      <Message>
        <h1 className="m-0 text-2xl">Meeting</h1>
        <p className="m-0">{messageOf(error)}</p>
        {toList}
      </Message>
    );
  }
  if (meeting) return children(meeting);
  if (error) {
    return (
      <Message>
        <div role="alert" className="contents">
          <p className="m-0">{messageOf(error)}</p>
          <Button variant="brand-outline" className={quietButton} onClick={() => void refetch()}>
            Nochmal versuchen
          </Button>
        </div>
        {toList}
      </Message>
    );
  }
  return (
    <Message>
      <WidgetNote>Meeting wird geladen …</WidgetNote>
    </Message>
  );
}
