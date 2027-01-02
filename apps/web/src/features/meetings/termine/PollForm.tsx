import {
  type CreateSchedulePollBody,
  SCHEDULE_POLL_LOCATION_MAX,
  SCHEDULE_POLL_TEXT_MAX,
  SCHEDULE_POLL_TITLE_MAX,
} from '@gruenerator/contracts';
import { cn, Input, SettingRow, Switch, Textarea, widgetFrame } from '@gruenerator/ui';
import { useId, useRef, useState } from 'react';
import { PiPlus } from 'react-icons/pi';

import { ErrorText } from '../components/ErrorText';

import { DatesEditor } from './DatesEditor';
import { SaveBar } from './SaveBar';
import { dayOf, rowsProblem, type SlotRow, sortRows, toSlots } from './slots';
import { clearOfBar, field, textButton } from './styles';

/** Everything about the poll except its dates, as the inputs hold it. */
export type PollFields = Omit<CreateSchedulePollBody, 'options'>;

export const EMPTY_FIELDS: PollFields = {
  title: '',
  description: null,
  location: null,
  closesOn: null,
  linkAccess: 'account',
};

const NO_ANSWERS: ReadonlyMap<string, number> = new Map();

/** The inputs keep what is typed, so a letter does not render the form and its dates again. */
function readFields(form: HTMLFormElement): PollFields {
  const data = new FormData(form);
  const text = (name: keyof PollFields) => (data.get(name) as string | null) ?? '';
  return {
    title: text('title'),
    description: text('description') || null,
    location: text('location') || null,
    closesOn: text('closesOn') || null,
    linkAccess: data.has('linkAccess') ? 'public' : 'account',
  };
}

function countText(rows: SlotRow[]): string {
  const problem = rowsProblem(rows);
  if (rows.length === 0) return 'Noch kein Termin';
  if (problem) return problem;
  const count = toSlots(rows).length;
  return count === 1 ? '1 Termin' : `${count} Termine`;
}

/** The same form creates a poll and changes one. */
export function PollForm({
  initialFields,
  initialRows,
  answers = NO_ANSWERS,
  submitLabel,
  isSaving,
  error,
  onSubmit,
}: {
  initialFields: PollFields;
  initialRows: SlotRow[];
  /** How many people answered a saved date, by `rowKey`. */
  answers?: ReadonlyMap<string, number>;
  submitLabel: string;
  isSaving: boolean;
  error: string | null;
  onSubmit: (fields: PollFields, rows: SlotRow[]) => void;
}) {
  const id = useId();
  const title = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState(() => sortRows(initialRows));
  const [isTitleMissing, setTitleMissing] = useState(false);
  // Which optional field was just opened, to start typing in it.
  const [opened, setOpened] = useState<'location' | 'description' | null>(null);
  const [shown, setShown] = useState({
    location: Boolean(initialFields.location),
    description: Boolean(initialFields.description),
  });
  const open = (name: 'location' | 'description') => {
    setShown((now) => ({ ...now, [name]: true }));
    setOpened(name);
  };

  return (
    <form
      noValidate
      className={`flex flex-col gap-6 ${clearOfBar}`}
      onSubmit={(event) => {
        event.preventDefault();
        if (rowsProblem(rows)) return;
        const fields = readFields(event.currentTarget);
        if (!fields.title.trim()) {
          setTitleMissing(true);
          title.current?.focus();
          return;
        }
        onSubmit(fields, rows);
      }}
    >
      <div className="flex max-w-[640px] flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}title`}>Titel</label>
          <Input
            id={`${id}title`}
            ref={title}
            name="title"
            defaultValue={initialFields.title}
            maxLength={SCHEDULE_POLL_TITLE_MAX}
            placeholder="Vorstandssitzung Januar"
            aria-invalid={isTitleMissing}
            aria-describedby={isTitleMissing ? `${id}missing` : undefined}
            onChange={() => setTitleMissing(false)}
            className={field}
          />
          {isTitleMissing && (
            <div id={`${id}missing`}>
              <ErrorText>Gib der Terminumfrage einen Titel.</ErrorText>
            </div>
          )}
        </div>
        {shown.location && (
          <label className="flex flex-col gap-1.5">
            Ort
            <Input
              // eslint-disable-next-line jsx-a11y/no-autofocus -- the person just asked for this field
              autoFocus={opened === 'location'}
              name="location"
              defaultValue={initialFields.location ?? ''}
              maxLength={SCHEDULE_POLL_LOCATION_MAX}
              placeholder="Geschäftsstelle oder Link zur Videokonferenz"
              className={field}
            />
          </label>
        )}
        {shown.description && (
          <label className="flex flex-col gap-1.5">
            Beschreibung
            <Textarea
              // eslint-disable-next-line jsx-a11y/no-autofocus -- the person just asked for this field
              autoFocus={opened === 'description'}
              name="description"
              defaultValue={initialFields.description ?? ''}
              maxLength={SCHEDULE_POLL_TEXT_MAX}
              className={cn(field, 'h-auto min-h-20')}
            />
          </label>
        )}
        {!(shown.location && shown.description) && (
          <div className="-my-2 -ml-3 flex flex-wrap">
            {!shown.description && (
              <button type="button" className={textButton} onClick={() => open('description')}>
                <PiPlus aria-hidden /> Beschreibung
              </button>
            )}
            {!shown.location && (
              <button type="button" className={textButton} onClick={() => open('location')}>
                <PiPlus aria-hidden /> Ort
              </button>
            )}
          </div>
        )}
      </div>

      <DatesEditor rows={rows} answers={answers} onChange={setRows} />

      <div
        className={cn(
          'grid items-center px-4 py-2 min-[700px]:grid-cols-2 min-[700px]:gap-10 lg:px-6',
          widgetFrame
        )}
      >
        <SettingRow title="Antworten bis (optional)">
          {(ids) => (
            <Input
              type="date"
              aria-labelledby={ids.labelledby}
              min={dayOf(new Date())}
              name="closesOn"
              defaultValue={initialFields.closesOn ?? ''}
              className={cn(field, 'w-40')}
            />
          )}
        </SettingRow>
        <SettingRow
          title="Auch ohne Konto"
          description="Wer den Link hat, kann mit Namen antworten. Gäste sehen deinen Namen und wie viele können, nicht wer."
        >
          {(ids) => (
            <Switch
              aria-labelledby={ids.labelledby}
              aria-describedby={ids.describedby}
              name="linkAccess"
              defaultChecked={initialFields.linkAccess === 'public'}
            />
          )}
        </SettingRow>
      </div>

      <SaveBar
        submitLabel={submitLabel}
        isSaving={isSaving}
        isDisabled={rowsProblem(rows) !== null}
        error={error}
      >
        {countText(rows)}
      </SaveBar>
    </form>
  );
}
