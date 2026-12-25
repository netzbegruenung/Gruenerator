import {
  type CreateSchedulePollBody,
  SCHEDULE_POLL_LOCATION_MAX,
  SCHEDULE_POLL_OPTIONS_MAX,
  SCHEDULE_POLL_TEXT_MAX,
  SCHEDULE_POLL_TITLE_MAX,
} from '@gruenerator/contracts';
import { formatPollDay } from '@gruenerator/shared/utils';
import { Button, Calendar, Input, SettingRow, Switch, Textarea, WidgetNote } from '@gruenerator/ui';
import { useId, useState } from 'react';
import { PiPlus, PiX } from 'react-icons/pi';

import { useAuthStore } from '../../../stores/authStore';
import { primaryButton } from '../components/buttons';
import { ErrorText } from '../components/ErrorText';

import { dateOf, dayOf, newRow, rowsProblem, type SlotRow, sortRows, withDays } from './slots';

/** Everything about the poll except its dates, as the inputs hold it. */
export type PollFields = Omit<CreateSchedulePollBody, 'options'>;

export const EMPTY_FIELDS: PollFields = {
  title: '',
  description: null,
  location: null,
  closesOn: null,
  linkAccess: 'account',
};

const field = 'h-11 text-base';

function SlotEditor({ rows, onChange }: { rows: SlotRow[]; onChange: (rows: SlotRow[]) => void }) {
  const locale = useAuthStore((s) => s.locale);
  const set = (key: string, change: Partial<SlotRow>) =>
    onChange(rows.map((row) => (row.key === key ? { ...row, ...change } : row)));
  const days = [...new Set(rows.map((row) => row.day))];
  const [first] = rows;
  const isMixed = rows.some(
    (row) => row.startTime !== first.startTime || row.endTime !== first.endTime
  );

  return (
    <div className="flex gap-6 max-md:flex-col">
      <Calendar
        mode="multiple"
        selected={days.map(dateOf)}
        defaultMonth={first && dateOf(first.day)}
        disabled={{ before: new Date() }}
        onSelect={(selected) => onChange(withDays(rows, (selected ?? []).map(dayOf)))}
        className="shrink-0 self-start rounded-widget border border-solid border-grey-300 [--cell-size:--spacing(10)] dark:border-grey-600"
      />
      <div className="min-w-0 flex-1">
        {rows.length === 0 ? (
          <WidgetNote>Klick im Kalender alle Tage an, die infrage kommen.</WidgetNote>
        ) : (
          <>
            <ul className="m-0 list-none p-0">
              {rows.map((row) => {
                const day = formatPollDay(row.day, locale, 'short');
                return (
                  <li
                    key={row.key}
                    className="flex flex-wrap items-center gap-1.5 py-1.5 max-md:gap-x-1"
                  >
                    <span className="w-40 shrink-0 text-base max-md:w-full">{day}</span>
                    <Input
                      type="time"
                      aria-label={`Beginn am ${day}`}
                      value={row.startTime}
                      onChange={(event) => set(row.key, { startTime: event.target.value })}
                      className={`${field} w-28`}
                    />
                    <span aria-hidden>–</span>
                    <Input
                      type="time"
                      aria-label={`Ende am ${day}`}
                      value={row.endTime}
                      onChange={(event) => set(row.key, { endTime: event.target.value })}
                      className={`${field} w-28`}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-11 rounded-full"
                      aria-label={`${day} ${row.startTime} entfernen`}
                      onClick={() => onChange(rows.filter(({ key }) => key !== row.key))}
                    >
                      <PiX aria-hidden />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-11 rounded-full"
                      disabled={rows.length >= SCHEDULE_POLL_OPTIONS_MAX}
                      title="Weitere Uhrzeit"
                      aria-label={`Weitere Uhrzeit am ${day}`}
                      onClick={() =>
                        onChange(
                          sortRows([...rows, newRow({ day: row.day, startTime: '', endTime: '' })])
                        )
                      }
                    >
                      <PiPlus aria-hidden />
                    </Button>
                  </li>
                );
              })}
            </ul>
            <WidgetNote>
              Ohne Uhrzeit gilt der Termin für den ganzen Tag. Mit + schlägst du am selben Tag
              mehrere Uhrzeiten vor.
            </WidgetNote>
            {isMixed && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-2 min-h-11"
                onClick={() =>
                  onChange(
                    rows.map((row) => ({
                      ...row,
                      startTime: first.startTime,
                      endTime: first.endTime,
                    }))
                  )
                }
              >
                Erste Uhrzeit für alle übernehmen
              </Button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/** The same form creates a poll and changes one. */
export function PollForm({
  initialFields,
  initialRows,
  submitLabel,
  isSaving,
  error,
  onSubmit,
}: {
  initialFields: PollFields;
  initialRows: SlotRow[];
  submitLabel: string;
  isSaving: boolean;
  error: string | null;
  onSubmit: (fields: PollFields, rows: SlotRow[]) => void;
}) {
  const id = useId();
  const [fields, setFields] = useState(initialFields);
  const [rows, setRows] = useState(initialRows);
  const [problem, setProblem] = useState<string | null>(null);
  const set = (change: Partial<PollFields>) => setFields((now) => ({ ...now, ...change }));
  const message = problem ?? error;

  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        const found = fields.title.trim()
          ? rowsProblem(rows)
          : 'Gib der Terminumfrage einen Titel.';
        setProblem(found);
        if (!found) onSubmit(fields, rows);
      }}
    >
      <label className="flex flex-col gap-1">
        Titel
        <Input
          value={fields.title}
          maxLength={SCHEDULE_POLL_TITLE_MAX}
          placeholder="Vorstandssitzung Januar"
          onChange={(event) => set({ title: event.target.value })}
          className={field}
        />
      </label>
      <label className="flex flex-col gap-1">
        Ort (optional)
        <Input
          value={fields.location ?? ''}
          maxLength={SCHEDULE_POLL_LOCATION_MAX}
          placeholder="Geschäftsstelle oder Link zur Videokonferenz"
          onChange={(event) => set({ location: event.target.value })}
          className={field}
        />
      </label>
      <label className="flex flex-col gap-1">
        Notiz (optional)
        <Textarea
          value={fields.description ?? ''}
          maxLength={SCHEDULE_POLL_TEXT_MAX}
          onChange={(event) => set({ description: event.target.value })}
          className="min-h-20 text-base"
        />
      </label>
      <section aria-labelledby={`${id}dates`}>
        <h2 id={`${id}dates`} className="m-0 mb-2 text-xl font-bold">
          Termine
        </h2>
        <SlotEditor rows={rows} onChange={setRows} />
      </section>
      <label className="flex flex-col gap-1">
        Antworten bis (optional)
        <Input
          type="date"
          min={dayOf(new Date())}
          value={fields.closesOn ?? ''}
          onChange={(event) => set({ closesOn: event.target.value || null })}
          className={`${field} w-48`}
        />
      </label>
      <SettingRow
        title="Auch ohne Konto"
        description="Wer den Link hat, kann mit Namen antworten. Gäste sehen deinen Namen und wie viele können, nicht wer."
      >
        {(ids) => (
          <Switch
            aria-labelledby={ids.labelledby}
            aria-describedby={ids.describedby}
            checked={fields.linkAccess === 'public'}
            onCheckedChange={(isPublic) => set({ linkAccess: isPublic ? 'public' : 'account' })}
          />
        )}
      </SettingRow>
      {message && <ErrorText>{message}</ErrorText>}
      <button type="submit" disabled={isSaving} className={`${primaryButton} self-end`}>
        {isSaving ? 'Wird gespeichert …' : submitLabel}
      </button>
    </form>
  );
}
