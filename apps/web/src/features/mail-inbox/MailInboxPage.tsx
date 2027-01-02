import { Alert, AlertDescription, Button, ConfirmDialogProvider, Skeleton } from '@gruenerator/ui';
import { useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';

import PageContainer from '../../components/common/PageContainer';

import AddressCard from './AddressCard';
import MessageList from './MessageList';
import SendersCard from './SendersCard';
import { useConfirmSender, useMailInboxOverview } from './useMailInbox';

const CONFIRM_PARAM = 'bestaetigen';

/** The link from the confirm mail: `?bestaetigen=<token>`. */
function useConfirmFromLink() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { mutate } = useConfirmSender();
  const token = searchParams.get(CONFIRM_PARAM);
  // A token works once; StrictMode runs the effect twice.
  const sent = useRef<string | null>(null);

  useEffect(() => {
    if (token === null) return;
    // Out of the address bar first, so no request carries it as Referer.
    setSearchParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        next.delete(CONFIRM_PARAM);
        return next;
      },
      { replace: true }
    );
    if (sent.current === token) return;
    sent.current = token;
    mutate(token);
  }, [token, mutate, setSearchParams]);

  return token !== null;
}

function Account({ overview }: { overview: ReturnType<typeof useMailInboxOverview> }) {
  if (overview.data) {
    return (
      <>
        <AddressCard address={overview.data.address} />
        <SendersCard senders={overview.data.senders} />
      </>
    );
  }
  if (overview.isError) {
    return (
      <Alert variant="destructive">
        <AlertDescription className="flex flex-wrap items-center gap-sm">
          Deine Adresse und die Absender konnten nicht geladen werden.
          <Button type="button" size="sm" variant="outline" onClick={() => void overview.refetch()}>
            Erneut versuchen
          </Button>
        </AlertDescription>
      </Alert>
    );
  }
  return (
    <div aria-busy="true">
      <Skeleton className="h-[180px] w-full rounded-xl" />
    </div>
  );
}

function Inbox() {
  const overview = useMailInboxOverview();

  if (overview.data === null) {
    return <p className="m-0">Der Mail-Eingang ist auf diesem Server nicht eingerichtet.</p>;
  }
  return (
    <div className="flex flex-col gap-lg">
      <Account overview={overview} />
      <MessageList />
    </div>
  );
}

export default function MailInboxPage() {
  // Nothing else is requested while the token is still in the address bar.
  const hasToken = useConfirmFromLink();

  return (
    <PageContainer maxWidth="md" title="Mail-Eingang">
      <ConfirmDialogProvider>{!hasToken && <Inbox />}</ConfirmDialogProvider>
    </PageContainer>
  );
}
