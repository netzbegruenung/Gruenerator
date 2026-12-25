import { type Meeting, type MeetingDecision, type MeetingTask } from '@gruenerator/contracts';
import { cn, widgetFrame } from '@gruenerator/ui';
import { useEffect, useId, useRef, useState } from 'react';
import { PiPlus } from 'react-icons/pi';

import { formatPosition } from '../formatMeeting';
import { personName, speakerName } from '../people';

import { plainButton, primaryButton } from './buttons';
import { ClipButton } from './ClipButton';
import { Person } from './Person';

const CLIP_SECONDS = 20;
const OTHER = 'other';

export type Entry = MeetingDecision | MeetingTask;
const isTask = (entry: Entry): entry is MeetingTask => 'unsure' in entry;

const blank = { text: '', at: null };

function Row({
  meeting,
  entry,
  takesFocus,
  onOpen,
}: {
  meeting: Meeting;
  entry: Entry;
  /** It was just closed. */
  takesFocus: boolean;
  onOpen: () => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (takesFocus) ref.current?.focus();
  }, [takesFocus]);
  const person = isTask(entry) ? personName(meeting.voices, entry) : null;
  return (
    <button
      ref={ref}
      type="button"
      onClick={onOpen}
      className="flex min-h-14 w-full cursor-pointer items-baseline gap-4 border-none bg-transparent px-6 py-4 text-left font-[inherit] text-base leading-normal text-foreground hover:bg-primary-50 max-md:px-4 dark:hover:bg-primary-950"
    >
      <span className="min-w-0 flex-1 break-words">{entry.text}</span>
      {isTask(entry) && person && (
        <strong className="max-w-[45%] shrink-0 text-right break-words text-primary-700 dark:text-primary-200">
          <Person name={person} unsure={entry.unsure} />
        </strong>
      )}
    </button>
  );
}

function Editor({
  meeting,
  entry,
  label,
  onChange,
  onClose,
  onRemove,
}: {
  meeting: Meeting;
  entry: Entry;
  label: string;
  onChange: (entry: Entry) => void;
  /** With what is in the fields. `isDone`: with „Fertig“, not just left. */
  onClose: (entry: Entry, isDone: boolean) => void;
  onRemove: () => void;
}) {
  const textId = useId();
  const personId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [before] = useState(entry.text);
  const [draft, setDraft] = useState(entry);
  useEffect(() => inputRef.current?.focus(), []);
  const { at } = entry;
  // Left empty, an entry keeps its old text: „Entfernen“ is what removes it.
  const complete = (next: Entry): Entry => ({ ...next, text: next.text.trim() || before });
  const update = (next: Entry) => {
    setDraft(next);
    onChange(complete(next));
  };
  const field =
    'h-12 w-full min-w-0 rounded-control border border-solid border-grey-400 bg-background px-3 font-[inherit] text-base text-foreground dark:border-grey-600';
  return (
    // Escape anywhere in it closes it; the fields themselves stay the controls.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <form
      aria-label={`${label} ändern`}
      className="flex flex-col gap-3 bg-primary-50 px-6 py-5 max-md:px-4 dark:bg-primary-950"
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClose(complete(draft), false);
      }}
      onSubmit={(event) => {
        event.preventDefault();
        onClose(complete(draft), true);
      }}
    >
      <label htmlFor={textId} className="sr-only">
        {label}
      </label>
      <input
        ref={inputRef}
        id={textId}
        type="text"
        maxLength={2000}
        value={draft.text}
        placeholder={isTask(entry) ? 'Was ist zu tun?' : 'Was wurde beschlossen?'}
        onChange={(event) => update({ ...draft, text: event.target.value })}
        className={field}
      />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {meeting.hasAudio && at !== null && (
          <ClipButton
            meetingId={meeting.id}
            from={at}
            to={at + CLIP_SECONDS}
            label={`${formatPosition(at)} anhören`}
            className="px-0"
          >
            <span>{formatPosition(at)} anhören</span>
          </ClipButton>
        )}
        {isTask(draft) && (
          <span className="flex min-w-0 items-center gap-2 max-md:w-full">
            <label htmlFor={personId}>Zuständig</label>
            <select
              id={personId}
              value={draft.voice ?? (draft.person ? OTHER : '')}
              onChange={({ target: { value } }) =>
                update({
                  ...draft,
                  voice: value && value !== OTHER ? value : null,
                  person: value === OTHER && isTask(entry) ? entry.person : null,
                  // Chosen by hand.
                  unsure: false,
                })
              }
              className={cn(field, 'h-11 max-md:flex-1 md:w-auto md:max-w-[220px]')}
            >
              <option value="">Offen</option>
              {isTask(entry) && entry.voice === null && entry.person && (
                <option value={OTHER}>{entry.person}</option>
              )}
              {meeting.voices.map(({ id }) => (
                <option key={id} value={id}>
                  {speakerName(meeting.voices, id)}
                </option>
              ))}
            </select>
          </span>
        )}
      </div>
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onRemove}
          className={cn(plainButton, '-ml-3 min-h-11 px-3 text-[#a82a21] dark:text-red-300')}
        >
          Entfernen
        </button>
        <button type="submit" className={cn(primaryButton, 'min-h-11')}>
          Fertig
        </button>
      </div>
    </form>
  );
}

/** Decisions or tasks: a list to read, one of them open to change. */
export function ReviewEntries({
  title,
  label,
  kind,
  meeting,
  openId,
  onOpen,
  onChange,
}: {
  title: string;
  label: string;
  kind: 'decision' | 'task';
  meeting: Meeting;
  openId: string | null;
  onOpen: (id: string | null) => void;
  /** An entry without text is to be removed. */
  onChange: (entry: Entry) => void;
}) {
  const titleId = useId();
  const addRef = useRef<HTMLButtonElement>(null);
  const [closedId, setClosedId] = useState<string | null>(null);
  const entries: Entry[] = kind === 'task' ? meeting.analysis.tasks : meeting.analysis.decisions;
  const isNew = openId !== null && !entries.some(({ id }) => id === openId);
  const added: Entry | null = !isNew
    ? null
    : kind === 'task'
      ? { id: openId, ...blank, voice: null, person: null, unsure: false }
      : { id: openId, ...blank };
  const rows = added ? [...entries, added] : entries;

  const change = (entry: Entry) => {
    // Still empty and never saved: nothing to remove.
    if (entry.text || !isNew) onChange(entry);
  };
  const close = (entry: Entry, isDone: boolean) => {
    if (isDone && isTask(entry) && entry.unsure) change({ ...entry, unsure: false });
    onOpen(null);
    setClosedId(entry.id);
    if (isNew) addRef.current?.focus();
  };
  return (
    <section aria-labelledby={titleId} className="mt-10">
      <h2 id={titleId} className="m-0 mb-3 text-2xl font-bold">
        {title}
      </h2>
      <div className={cn('overflow-hidden', widgetFrame)}>
        {rows.length > 0 && (
          <ul className="m-0 list-none p-0">
            {rows.map((entry) => (
              <li
                key={entry.id}
                className="border-0 border-b border-solid border-grey-100 dark:border-grey-800"
              >
                {entry.id === openId ? (
                  <Editor
                    meeting={meeting}
                    entry={entry}
                    label={label}
                    onChange={change}
                    onClose={close}
                    onRemove={() => {
                      change({ ...entry, text: '' });
                      onOpen(null);
                      addRef.current?.focus();
                    }}
                  />
                ) : (
                  <Row
                    meeting={meeting}
                    entry={entry}
                    takesFocus={entry.id === closedId && openId === null}
                    onOpen={() => {
                      setClosedId(null);
                      onOpen(entry.id);
                    }}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
        <button
          ref={addRef}
          type="button"
          onClick={() => {
            setClosedId(null);
            onOpen(crypto.randomUUID());
          }}
          className="flex min-h-14 w-full cursor-pointer items-center gap-2 border-none bg-transparent px-6 font-[inherit] text-base font-bold text-primary-700 hover:bg-primary-50 max-md:px-4 dark:text-primary-200 dark:hover:bg-primary-950"
        >
          <PiPlus aria-hidden className="size-5" />
          {label} ergänzen
        </button>
      </div>
    </section>
  );
}
