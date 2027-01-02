import { type MailInboxMessageSummary } from '@gruenerator/contracts';
import { Alert, AlertDescription, Badge, Button, Skeleton, toast } from '@gruenerator/ui';
import { useEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';

import { formatRelativeDate } from '../../utils/dateFormatter';

import { REJECT_REASON_LABELS } from './rejectReasons';
import {
  addSenderErrorText,
  mailPath,
  mailSender,
  mailSubject,
  useAddSender,
  useMailMessages,
} from './useMailInbox';

function MessageRow({ mail }: { mail: MailInboxMessageSummary }) {
  const add = useAddSender();
  const subject = mailSubject(mail.subject);
  const attachments = mail.attachmentCount === 1 ? '1 Anhang' : `${mail.attachmentCount} Anhänge`;

  const confirmSender = () => {
    if (add.isPending) return;
    add.mutate(mail.from, {
      onSuccess: (sender) =>
        toast.success(
          // Older rejected mails keep the button after the address was confirmed.
          sender.confirmed
            ? `${sender.email} ist schon bestätigt. Leite die Mail noch einmal weiter.`
            : `Wir haben eine Bestätigungsmail an ${sender.email} geschickt. Leite die Mail nach der Bestätigung noch einmal weiter.`
        ),
      onError: (err) => toast.error(addSenderErrorText(err)),
    });
  };

  return (
    <li className="flex flex-col gap-xs rounded-lg border border-border p-md">
      <p className="m-0 font-medium break-words text-foreground-heading">
        {mail.status === 'accepted' ? (
          <Link to={mailPath(mail)} className="underline underline-offset-4">
            {subject}
          </Link>
        ) : (
          subject
        )}
      </p>
      <p className="m-0 text-sm break-words text-muted-foreground">
        <span id={`mail-from-${mail.id}`}>{mailSender(mail.from)}</span> ·{' '}
        {formatRelativeDate(mail.receivedAt)}
        {mail.attachmentCount > 0 && ` · ${attachments}`}
      </p>
      {(mail.spamSuspect || mail.rejectReason) && (
        <div className="flex flex-wrap gap-xs">
          {mail.rejectReason && (
            <Badge variant="outline" className="whitespace-normal">
              Abgewiesen: {REJECT_REASON_LABELS[mail.rejectReason]}
            </Badge>
          )}
          {mail.spamSuspect && <Badge variant="outline">Spamverdacht</Badge>}
        </div>
      )}
      {mail.canConfirmSender && (
        <div className="flex flex-col items-start gap-xs">
          <p className="m-0 text-sm">
            Bestätige die Adresse und leite die Mail danach noch einmal weiter.
          </p>
          {/* Named by the visible address, not by `aria-label`: Sentry records that one. */}
          <Button
            id={`mail-confirm-${mail.id}`}
            type="button"
            size="sm"
            variant="outline"
            aria-labelledby={`mail-confirm-${mail.id} mail-from-${mail.id}`}
            aria-disabled={add.isPending}
            className="aria-disabled:pointer-events-none aria-disabled:opacity-50"
            onClick={confirmSender}
          >
            Adresse bestätigen
          </Button>
        </div>
      )}
    </li>
  );
}

export default function MessageList() {
  const list = useMailMessages();
  const headingRef = useRef<HTMLHeadingElement>(null);
  // A deleted mail's page is gone together with its button; the focus lands here.
  const focusHeading = (useLocation().state as { focusList?: boolean } | null)?.focusList;
  useEffect(() => {
    if (focusHeading) headingRef.current?.focus();
  }, [focusHeading]);
  const mails = list.data?.pages.flatMap((page) => page.messages) ?? [];

  return (
    <section aria-labelledby="mail-inbox-messages" className="flex flex-col gap-sm">
      <h2
        ref={headingRef}
        tabIndex={-1}
        id="mail-inbox-messages"
        className="m-0 text-lg font-semibold text-foreground-heading"
      >
        Mails
      </h2>
      {list.isPending ? (
        <div className="flex flex-col gap-sm" aria-busy="true">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="h-[72px] w-full rounded-lg" />
          ))}
        </div>
      ) : (
        <>
          {mails.length > 0 && (
            <ul className="m-0 flex list-none flex-col gap-sm p-0">
              {mails.map((mail) => (
                <MessageRow key={mail.id} mail={mail} />
              ))}
            </ul>
          )}
          {list.isError ? (
            <Alert variant="destructive">
              <AlertDescription className="flex flex-wrap items-center gap-sm">
                Die Mails konnten nicht geladen werden.
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    void (list.isFetchNextPageError ? list.fetchNextPage() : list.refetch())
                  }
                >
                  Erneut versuchen
                </Button>
              </AlertDescription>
            </Alert>
          ) : mails.length === 0 ? (
            <p className="m-0 py-lg text-center">
              Noch keine Mails. Leite eine Mail an deine Adresse weiter.
            </p>
          ) : (
            list.hasNextPage && (
              <div className="flex justify-center">
                <Button
                  type="button"
                  variant="outline"
                  aria-disabled={list.isFetchingNextPage}
                  aria-busy={list.isFetchingNextPage}
                  className="aria-disabled:pointer-events-none aria-disabled:opacity-50"
                  onClick={() => {
                    if (!list.isFetchingNextPage) void list.fetchNextPage();
                  }}
                >
                  Ältere Mails laden
                </Button>
              </div>
            )
          )}
        </>
      )}
    </section>
  );
}
