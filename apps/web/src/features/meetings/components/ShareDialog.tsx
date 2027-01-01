import { type Meeting, type MeetingShareKind } from '@gruenerator/contracts';
import { Button, Dialog, DialogFrame, WidgetNote } from '@gruenerator/ui';
import { useId, useState } from 'react';

import { messageOf, useMeetingShares } from '../useMeetings';

import { quietButton } from './buttons';
import { ErrorText } from './ErrorText';
import { UnreviewedHint } from './UnreviewedHint';

interface Target {
  id: string;
  name: string;
}

function ShareSection({
  title,
  pickLabel,
  shared,
  candidates,
  disabled,
  onChange,
}: {
  title: string;
  pickLabel: string;
  shared: Target[];
  candidates: Target[];
  disabled: boolean;
  onChange: (targetId: string, isShared: boolean) => void;
}) {
  const titleId = useId();
  const [pick, setPick] = useState('');
  return (
    <section aria-labelledby={titleId} className="min-w-0">
      <h3 id={titleId} className="m-0 mb-1 font-body text-base font-bold tracking-normal">
        {title}
      </h3>
      <ul className="m-0 list-none p-0">
        {shared.map(({ id, name }) => (
          <li key={id} className="flex min-h-11 items-center gap-sm">
            <span className="min-w-0 flex-1 truncate">{name}</span>
            <Button
              variant="brand-ghost"
              className={quietButton}
              disabled={disabled}
              aria-label={`${name} entfernen`}
              onClick={() => onChange(id, false)}
            >
              Entfernen
            </Button>
          </li>
        ))}
      </ul>
      {candidates.length > 0 && (
        <div className="mt-1 flex items-center gap-sm">
          <select
            aria-label={pickLabel}
            value={pick}
            onChange={(event) => setPick(event.target.value)}
            className="h-11 min-w-0 flex-1 rounded-control border border-solid border-grey-400 bg-background px-3 font-[inherit] text-base text-foreground dark:border-grey-600"
          >
            <option value="">{pickLabel} …</option>
            {candidates.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
          <Button
            variant="brand-outline"
            className={quietButton}
            disabled={!pick || disabled}
            onClick={() => {
              onChange(pick, true);
              setPick('');
            }}
          >
            Teilen
          </Button>
        </div>
      )}
      {shared.length === 0 && candidates.length === 0 && (
        <WidgetNote>Hier gibt es noch nichts zum Teilen.</WidgetNote>
      )}
    </section>
  );
}

export function ShareDialog({ meeting, onClose }: { meeting: Meeting; onClose: () => void }) {
  const { shares, change } = useMeetingShares(meeting.id);
  const set = (kind: MeetingShareKind) => (targetId: string, isShared: boolean) =>
    change.mutate({ kind, targetId, isShared });
  const project = (g: { groupId: string; name: string }) => ({ id: g.groupId, name: g.name });
  const person = (p: { userId: string; displayName: string }) => ({
    id: p.userId,
    name: p.displayName,
  });
  const { data } = shares;
  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogFrame
        title="Meeting teilen"
        description="Wer es sieht, kann lesen, fragen und Aufgaben exportieren, aber nichts ändern. Solange Meetings im Test sind, sehen nur Admins geteilte Meetings."
        className="sm:max-w-[480px]"
      >
        <UnreviewedHint meeting={meeting} />
        {change.error && <ErrorText>{messageOf(change.error)}</ErrorText>}
        {shares.isPending ? (
          <WidgetNote>Wird geladen …</WidgetNote>
        ) : !data ? (
          <div className="flex flex-col items-start gap-sm">
            <WidgetNote>{messageOf(shares.error)}</WidgetNote>
            <Button
              variant="brand-outline"
              className={quietButton}
              onClick={() => void shares.refetch()}
            >
              Nochmal versuchen
            </Button>
          </div>
        ) : (
          <>
            <ShareSection
              title="Projekte"
              pickLabel="Projekt wählen"
              shared={data.projects.map(project)}
              candidates={data.candidates.projects.map(project)}
              disabled={change.isPending}
              onChange={set('project')}
            />
            <ShareSection
              title="Personen"
              pickLabel="Person wählen"
              shared={data.people.map(person)}
              candidates={data.candidates.people.map(person)}
              disabled={change.isPending}
              onChange={set('person')}
            />
          </>
        )}
      </DialogFrame>
    </Dialog>
  );
}
