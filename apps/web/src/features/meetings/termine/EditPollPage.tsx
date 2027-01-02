import { SCHEDULE_POLL_COPY } from '@gruenerator/contracts';
import { type SchedulePoll } from '@gruenerator/contracts';
import { ConfirmDialogProvider, useConfirm, WidgetNote } from '@gruenerator/ui';
import { useCallback, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';

import withAuthRequired from '../../../components/common/LoginRequired/withAuthRequired';
import PageContainer from '../../../components/common/PageContainer';
import { useHostAwareBack } from '../../../hooks/useHostAwareBack';
import { useNativeEditorBar } from '../../../hooks/useNativeEditorBar';
import { messageOf } from '../useMeetings';

import { pollPath } from './paths';
import { type PollFields, PollForm } from './PollForm';
import { answersByRow, diffSlots, type SlotRow, toRow } from './slots';
import { formPage } from './styles';
import { useChangePoll, usePoll } from './usePolls';

const TITLE = `${SCHEDULE_POLL_COPY.name} bearbeiten`;
const BAR = { title: TITLE, canEdit: false, onRename: () => {} };
/** Closing gives up what was not saved, as the link back does. */
const saveNothing = () => Promise.resolve();

function EditForm({ poll, id, token }: { poll: SchedulePoll; id: string; token: string }) {
  const navigate = useNavigate();
  const confirm = useConfirm();
  const change = useChangePoll(id);
  const back = pollPath(token);
  // In the app the bar's close button leads back to the poll, where the page came from there.
  const cameFromPoll = useLocation().key !== 'default';
  const backToPoll = useCallback(() => void navigate(-1), [navigate]);
  useHostAwareBack(back, saveNothing, cameFromPoll ? backToPoll : undefined);
  const isInAppBar = useNativeEditorBar(BAR);

  // What the form started from. The poll itself may be refetched while it is open, and
  // what others changed since then must not be undone by saving.
  const [start] = useState(() => ({
    options: poll.options,
    fields: {
      title: poll.title,
      description: poll.description,
      location: poll.location,
      closesOn: poll.closesOn,
      linkAccess: poll.manage?.linkAccess ?? 'account',
    } satisfies PollFields,
  }));

  const save = async (fields: PollFields, rows: SlotRow[]) => {
    const { addOptions, removeOptionIds } = diffSlots(start.options, rows);
    const slots = {
      addOptions,
      removeOptionIds: removeOptionIds.filter((gone) => poll.options.some((o) => o.id === gone)),
    };
    const changedFields = Object.fromEntries(
      Object.entries(fields).filter(
        ([name, value]) => value !== start.fields[name as keyof PollFields]
      )
    ) as Partial<PollFields>;
    const isAnswered = poll.options.some(
      (o) => slots.removeOptionIds.includes(o.id) && o.yes + o.maybe + o.no > 0
    );
    if (
      isAnswered &&
      !(await confirm({
        title: 'Antworten verwerfen?',
        description:
          'Auf einen Termin, den du änderst oder entfernst, wurde schon geantwortet. Diese Antworten gehen verloren.',
        confirmLabel: 'Trotzdem speichern',
      }))
    ) {
      return;
    }
    change.mutate(
      { kind: 'update', body: { ...changedFields, ...slots, discardVotes: isAnswered } },
      { onSuccess: () => void navigate(back) }
    );
  };

  return (
    <>
      {!isInAppBar && (
        <Link to={back} className="text-primary-700 dark:text-primary-200">
          Zurück zur Umfrage
        </Link>
      )}
      <h1
        className={
          isInAppBar
            ? 'sr-only'
            : 'mt-2 mb-6 text-[28px] leading-tight font-bold text-foreground-heading'
        }
      >
        {TITLE}
      </h1>
      <PollForm
        initialFields={start.fields}
        initialRows={start.options.map(toRow)}
        answers={answersByRow(poll.options)}
        submitLabel="Speichern"
        isSaving={change.isPending}
        error={change.error && messageOf(change.error)}
        onSubmit={(fields, rows) => void save(fields, rows)}
      />
    </>
  );
}

function EditPollPage() {
  const { token = '' } = useParams<{ token: string }>();
  const { data: poll, error, isPending } = usePoll(token);
  return (
    <ConfirmDialogProvider>
      <PageContainer bgClassName="bg-background" className={formPage}>
        {isPending ? (
          <WidgetNote>Umfrage wird geladen …</WidgetNote>
        ) : !poll ? (
          <WidgetNote role="alert">{messageOf(error)}</WidgetNote>
        ) : poll.manage ? (
          <EditForm poll={poll} id={poll.manage.id} token={token} />
        ) : (
          <WidgetNote>Nur wer die Umfrage angelegt hat, kann sie bearbeiten.</WidgetNote>
        )}
      </PageContainer>
    </ConfirmDialogProvider>
  );
}

export default withAuthRequired(EditPollPage, { title: TITLE });
