import { type MailInboxMessage } from '@gruenerator/contracts';
import { Alert, AlertDescription, Badge, Button, Skeleton } from '@gruenerator/ui';
import { PiDownloadSimple, PiTrash } from 'react-icons/pi';
import { Link, useNavigate, useParams } from 'react-router-dom';

import PageContainer from '../../components/common/PageContainer';
import { formatFileSize } from '../../utils/formatFileSize';

import { REJECT_REASON_LABELS } from './rejectReasons';
import {
  MAIL_INBOX_PATH,
  mailSender,
  mailSubject,
  useDownloadAttachment,
  useMailMessage,
  useTrashMail,
} from './useMailInbox';

const formatDateTime = (iso: string): string =>
  new Date(iso).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' });

/** The mail is plain text from a stranger: React text nodes only, nothing linked. */
function Mail({ mail }: { mail: MailInboxMessage }) {
  const navigate = useNavigate();
  const trash = useTrashMail();
  const download = useDownloadAttachment();

  return (
    <article className="flex flex-col gap-lg">
      <header className="flex flex-col gap-sm">
        <h1 className="m-0 text-2xl font-semibold break-words text-foreground-heading">
          {mailSubject(mail.subject)}
        </h1>
        <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-md gap-y-xs text-sm">
          <dt className="text-muted-foreground">Von</dt>
          <dd className="m-0 min-w-0 break-all">{mailSender(mail.from)}</dd>
          <dt className="text-muted-foreground">An</dt>
          <dd className="m-0 min-w-0 break-all">{mail.to}</dd>
          <dt className="text-muted-foreground">Empfangen</dt>
          <dd className="m-0">{formatDateTime(mail.receivedAt)}</dd>
          {mail.sentAt && (
            <>
              <dt className="text-muted-foreground">Gesendet</dt>
              <dd className="m-0">{formatDateTime(mail.sentAt)}</dd>
            </>
          )}
        </dl>
        <div className="flex flex-wrap items-center gap-sm">
          {mail.rejectReason && (
            <Badge variant="outline" className="whitespace-normal">
              Abgewiesen: {REJECT_REASON_LABELS[mail.rejectReason]}
            </Badge>
          )}
          {mail.spamSuspect && <Badge variant="outline">Spamverdacht</Badge>}
          {mail.status === 'accepted' && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-disabled={trash.isPending}
              className="aria-disabled:pointer-events-none aria-disabled:opacity-50"
              onClick={() => {
                if (trash.isPending) return;
                trash.mutate(mail, {
                  onSuccess: () => void navigate(MAIL_INBOX_PATH, { state: { focusList: true } }),
                });
              }}
            >
              <PiTrash aria-hidden="true" className="mr-xs size-4" />
              Löschen
            </Button>
          )}
        </div>
      </header>

      {mail.attachments.length > 0 && (
        <section aria-labelledby="mail-attachments" className="flex flex-col gap-sm">
          <h2 id="mail-attachments" className="m-0 text-lg font-semibold text-foreground-heading">
            Anhänge
          </h2>
          <ul className="m-0 flex list-none flex-col items-start gap-xs p-0">
            {mail.attachments.map((attachment) => (
              <li key={attachment.id} className="max-w-full">
                <Button
                  type="button"
                  variant="outline"
                  className="h-auto max-w-full text-left whitespace-normal aria-disabled:pointer-events-none aria-disabled:opacity-50"
                  aria-disabled={download.isPending}
                  onClick={() => {
                    if (!download.isPending) download.mutate(attachment);
                  }}
                >
                  <PiDownloadSimple aria-hidden="true" className="mr-xs size-4 shrink-0" />
                  <span className="min-w-0 break-all">
                    {attachment.name} ({formatFileSize(attachment.sizeBytes)})
                  </span>
                  <span className="sr-only"> herunterladen</span>
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="rounded-lg border border-border p-md [overflow-wrap:anywhere] whitespace-pre-wrap">
        {mail.text}
      </div>
    </article>
  );
}

export default function MailMessagePage() {
  const { ref = '' } = useParams<{ ref: string }>();
  const message = useMailMessage(ref);

  return (
    <PageContainer maxWidth="md">
      <p className="mt-0 mb-md max-md:ml-16">
        <Link to={MAIL_INBOX_PATH} className="underline underline-offset-4">
          Zum Mail-Eingang
        </Link>
      </p>
      {message.data ? (
        <Mail mail={message.data} />
      ) : message.data === null ? (
        <h1 className="m-0 text-2xl font-semibold text-foreground-heading">
          Diese Mail gibt es nicht.
        </h1>
      ) : message.isError ? (
        <Alert variant="destructive">
          <AlertDescription className="flex flex-wrap items-center gap-sm">
            Die Mail konnte nicht geladen werden.
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void message.refetch()}
            >
              Erneut versuchen
            </Button>
          </AlertDescription>
        </Alert>
      ) : (
        <div aria-busy="true">
          <Skeleton className="h-[240px] w-full rounded-lg" />
        </div>
      )}
    </PageContainer>
  );
}
