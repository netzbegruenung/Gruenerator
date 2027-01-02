import { SCHEDULE_POLL_COPY } from '@gruenerator/contracts';
import { type SchedulePoll } from '@gruenerator/contracts';
import { addItemsToGroup } from '@gruenerator/shared/groups';
import {
  Button,
  CopyLinkRow,
  Dialog,
  DialogFrame,
  SettingRow,
  Switch,
  useAnnouncement,
  WidgetNote,
} from '@gruenerator/ui';
import { useMutation } from '@tanstack/react-query';
import { useId, useState } from 'react';

import { useGroups } from '../../groups/hooks/useGroups';
import { quietButton } from '../components/buttons';
import { ErrorText } from '../components/ErrorText';
import { messageOf } from '../useMeetings';

import { pollPath } from './paths';
import { useChangePoll } from './usePolls';

function ProjectShare({ pollId, title }: { pollId: string; title: string }) {
  const id = useId();
  const { userGroups } = useGroups({ isActive: true });
  const [groupId, setGroupId] = useState('');
  const share = useMutation({
    meta: { silent: true },
    mutationFn: async (group: { id: string; name: string }) => {
      const item = { contentType: 'schedule_polls' as const, id: pollId, title };
      const { firstError } = await addItemsToGroup(group.id, [item], null);
      if (firstError) throw new Error(firstError);
      return group.name;
    },
    onSuccess: () => setGroupId(''),
  });
  const done = share.data ? `Die Umfrage liegt jetzt in „${share.data}“.` : '';
  useAnnouncement(done);
  // The system project reaches everybody on the platform.
  const projects = (userGroups ?? []).filter((group) => !group.is_system);
  if (projects.length === 0) return null;

  return (
    <section>
      <label htmlFor={id} className="mb-1 block">
        In ein Projekt legen
      </label>
      <div className="flex items-center gap-sm">
        <select
          id={id}
          value={groupId}
          onChange={(event) => setGroupId(event.target.value)}
          className="h-11 min-w-0 flex-1 rounded-control border border-solid border-grey-400 bg-background px-3 font-[inherit] text-base text-foreground dark:border-grey-600"
        >
          <option value="">Projekt wählen …</option>
          {projects.map((group) => (
            <option key={group.id} value={group.id}>
              {group.name}
            </option>
          ))}
        </select>
        <Button
          variant="brand-outline"
          className={quietButton}
          disabled={!groupId || share.isPending}
          onClick={() => {
            const group = projects.find((g) => g.id === groupId);
            if (group) share.mutate(group);
          }}
        >
          Teilen
        </Button>
      </div>
      {done && <WidgetNote>{done}</WidgetNote>}
      {share.error && <ErrorText>{share.error.message}</ErrorText>}
    </section>
  );
}

export function SharePollDialog({
  poll,
  manage,
  token,
  onClose,
}: {
  poll: SchedulePoll;
  manage: NonNullable<SchedulePoll['manage']>;
  token: string;
  onClose: () => void;
}) {
  const change = useChangePoll(manage.id);
  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogFrame
        title={`${SCHEDULE_POLL_COPY.name} teilen`}
        description="Wer den Link öffnet, kann antworten. Verwalten kannst nur du."
        className="sm:max-w-[480px]"
      >
        <CopyLinkRow
          value={new URL(pollPath(token), window.location.origin).href}
          copyLabel="Link kopieren"
          copiedLabel="Kopiert"
        />
        <SettingRow
          title="Auch ohne Konto"
          description="Wer den Link hat, kann mit Namen antworten. Gäste sehen deinen Namen und wie viele können, nicht wer."
        >
          {(ids) => (
            <Switch
              aria-labelledby={ids.labelledby}
              aria-describedby={ids.describedby}
              checked={manage.linkAccess === 'public'}
              disabled={change.isPending}
              onCheckedChange={(isPublic) =>
                change.mutate({
                  kind: 'update',
                  body: { linkAccess: isPublic ? 'public' : 'account' },
                })
              }
            />
          )}
        </SettingRow>
        {change.error && <ErrorText>{messageOf(change.error)}</ErrorText>}
        <ProjectShare pollId={manage.id} title={poll.title} />
      </DialogFrame>
    </Dialog>
  );
}
