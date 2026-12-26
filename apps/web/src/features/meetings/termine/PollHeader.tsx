import { type SchedulePoll } from '@gruenerator/contracts';
import {
  FloatingEditorHeader,
  FloatingPill,
  PillMenuItem,
  PillTitle,
} from '@gruenerator/shared/components/EditorChrome';
import { postToNativeHost } from '@gruenerator/shared/platform';
import { toast, useConfirm } from '@gruenerator/ui';
import { memo, type ReactNode, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { type MenuAction, toBarActions } from '../../../components/common/ActionMenu';
import { useNativeEditorBar } from '../../../hooks/useNativeEditorBar';
import { isEmbedded } from '../../../utils/platform';
import { primaryButton } from '../components/buttons';
import { messageOf } from '../useMeetings';

import { ManageAnswersDialog } from './ManageAnswersDialog';
import { editPollPath, POLLS_PATH } from './paths';
import { SharePollDialog } from './SharePollDialog';
import { useChangePoll } from './usePolls';

type Manage = NonNullable<SchedulePoll['manage']>;

const showError = (error: Error) => toast.error(messageOf(error));

/** Changing the title is part of „Bearbeiten“, not of the app's bar. */
const onRename = () => {};

/** Stays at the top; the negative margin takes back the padding `inline` brings along. */
function Bar({ start, end }: { start: ReactNode; end?: ReactNode }) {
  return (
    <div className="pointer-events-none sticky top-0 z-20 -mx-4 [.desktop-layout_&]:top-[var(--titlebar-height)]">
      <FloatingEditorHeader
        inline
        start={
          // The title may take all the room there is beside „Teilen“.
          <FloatingPill className="[&_.ec-title]:max-w-none!">{start}</FloatingPill>
        }
        end={end}
      />
    </div>
  );
}

/** For who only answers: the title, and nothing to do. */
function ViewerHeader({ title }: { title: string }) {
  const isInAppBar = useNativeEditorBar({ title, canEdit: false, onRename });
  if (isInAppBar) return <h1 className="sr-only">{title}</h1>;
  return <Bar start={<PillTitle title={title} />} />;
}

function OwnerHeader({
  poll,
  manage,
  token,
}: {
  poll: SchedulePoll;
  manage: Manage;
  token: string;
}) {
  const navigate = useNavigate();
  const confirm = useConfirm();
  const change = useChangePoll(manage.id);
  const [isManaging, setManaging] = useState(false);
  /** The dialog an entry opens, until the menu has given the focus back to the title. */
  const waiting = useRef<(() => void) | null>(null);
  // In the address: a new poll opens with it, because the link is what comes next.
  const [params, setParams] = useSearchParams();
  const setShareOpen = (isOpen: boolean) =>
    setParams(isOpen ? { teilen: '1' } : {}, { replace: true });

  const handleDelete = async () => {
    const confirmed = await confirm({
      title: 'Terminumfrage löschen?',
      description: `„${poll.title}“ kommt in den Papierkorb. Der Link funktioniert dann nicht mehr.`,
    });
    if (!confirmed) return;
    change.mutate(
      { kind: 'remove' },
      {
        // In the app the page is a screen of its own: close it instead of showing the web's list.
        onSuccess: () =>
          isEmbedded() ? postToNativeHost({ type: 'CLOSE' }) : void navigate(POLLS_PATH),
        onError: showError,
      }
    );
  };
  const removeAnswer = async (who: { id: string; name: string }) => {
    const confirmed = await confirm({
      title: 'Antwort entfernen?',
      description: `Die Antwort von ${who.name} wird endgültig gelöscht.`,
      confirmLabel: 'Entfernen',
    });
    if (confirmed)
      change.mutate({ kind: 'removeAnswer', answerId: who.id }, { onError: showError });
  };

  const edit: MenuAction = {
    label: 'Bearbeiten',
    run: () => void navigate(editPollPath(token)),
  };
  const manageAnswers: MenuAction = {
    label: 'Antworten verwalten',
    run: () => setManaging(true),
  };
  const remove: MenuAction = { label: 'Löschen', run: () => void handleDelete() };
  const hasAnswers = poll.answerCount > 0;
  const isInAppBar = useNativeEditorBar({
    title: poll.title,
    canEdit: false,
    onRename,
    onShare: () => setShareOpen(true),
    actions: toBarActions([edit, ...(hasAnswers ? [manageAnswers] : []), remove]),
  });

  return (
    <>
      {isInAppBar ? (
        <h1 className="sr-only">{poll.title}</h1>
      ) : (
        <Bar
          start={
            <PillTitle
              title={poll.title}
              menuLabel="Menü der Terminumfrage"
              leadingItems={
                <>
                  <PillMenuItem onSelect={edit.run}>{edit.label}</PillMenuItem>
                  {hasAnswers && (
                    <PillMenuItem
                      onSelect={() => {
                        waiting.current = manageAnswers.run;
                      }}
                    >
                      {manageAnswers.label}
                    </PillMenuItem>
                  )}
                </>
              }
              extraItems={
                <PillMenuItem
                  variant="destructive"
                  onSelect={() => {
                    waiting.current = remove.run;
                  }}
                >
                  {remove.label}
                </PillMenuItem>
              }
              onMenuCloseAutoFocus={() => {
                waiting.current?.();
                waiting.current = null;
              }}
            />
          }
          end={
            <button
              type="button"
              className={`${primaryButton} shrink-0`}
              onClick={() => setShareOpen(true)}
            >
              Teilen
            </button>
          }
        />
      )}
      {params.has('teilen') && (
        <SharePollDialog
          poll={poll}
          manage={manage}
          token={token}
          onClose={() => setShareOpen(false)}
        />
      )}
      {isManaging && poll.answers && (
        <ManageAnswersDialog
          answers={poll.answers}
          onRemove={(who) => void removeAnswer(who)}
          onClose={() => setManaging(false)}
        />
      )}
    </>
  );
}

/** Memoized: nothing here depends on the answer someone is choosing below. */
export const PollHeader = memo(function PollHeader({
  poll,
  token,
}: {
  poll: SchedulePoll;
  token: string;
}) {
  return poll.manage ? (
    <OwnerHeader poll={poll} manage={poll.manage} token={token} />
  ) : (
    <ViewerHeader title={poll.title} />
  );
});
