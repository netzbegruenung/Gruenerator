/**
 * EXPERIMENTAL — presentational recurrence + delivery picker. Controlled via
 * `value`/`onChange` (a {@link ScheduleState}). Shared by the agent builder's
 * Zeitplan tab; mirrors the structured recurrence editor from the board
 * ScheduleDialog (frequency / time / weekday / month-day / timezone / delivery).
 */
import { type ScheduleFrequency, type RecurringTaskDelivery } from '@gruenerator/contracts';
import {
  DELIVERY_LABEL,
  TIMEZONES,
  WEEKDAYS,
  type ScheduleState,
} from '@gruenerator/shared/grueneratoren';
import { cn } from '@gruenerator/ui';
import { useId } from 'react';

import { TimeField } from '../../components/common/TimeField';

const boxCls =
  'h-11 w-full rounded-sm border-0 bg-input-bg text-sm text-input-text outline-none transition-all focus-visible:ring-[3px] focus-visible:ring-ring';
const selectCls = `${boxCls} px-sm`;
const labelCls = 'flex flex-col gap-xs text-sm font-medium';

interface RecurrenceFieldsProps {
  value: ScheduleState;
  onChange: (next: ScheduleState) => void;
}

export function RecurrenceFields({ value, onChange }: RecurrenceFieldsProps) {
  const timeId = useId();
  const patch = (p: Partial<ScheduleState>) => onChange({ ...value, ...p });

  const time = `${String(value.hour).padStart(2, '0')}:${String(value.minute).padStart(2, '0')}`;
  const onTime = (t: string) => {
    const [hour, minute] = t.split(':').map(Number);
    patch({ hour, minute });
  };

  const toggleWeekday = (day: number) =>
    patch({
      byweekday: value.byweekday.includes(day)
        ? value.byweekday.filter((d) => d !== day)
        : [...value.byweekday, day].sort((a, b) => a - b),
    });

  return (
    <div className="flex flex-col gap-md">
      <div className="grid grid-cols-1 gap-md sm:grid-cols-2">
        <label className={labelCls}>
          Häufigkeit
          <select
            className={selectCls}
            value={value.frequency}
            onChange={(e) => patch({ frequency: e.target.value as ScheduleFrequency })}
          >
            <option value="daily">Täglich</option>
            <option value="weekly">Wöchentlich</option>
            <option value="monthly">Monatlich</option>
          </select>
        </label>
        <div className={labelCls}>
          <label htmlFor={timeId}>Uhrzeit</label>
          <TimeField
            id={timeId}
            value={time}
            onChange={(next) => next && onTime(next)}
            className={cn(boxCls, 'dark:bg-input-bg')}
          />
        </div>
      </div>

      {value.frequency === 'weekly' && (
        <div className={labelCls}>
          Wochentage
          <div className="flex flex-wrap gap-xs">
            {WEEKDAYS.map((label, day) => {
              const active = value.byweekday.includes(day);
              return (
                <button
                  key={label}
                  type="button"
                  onClick={() => toggleWeekday(day)}
                  className={`h-9 w-10 rounded-md border text-xs font-medium transition-colors ${
                    active
                      ? 'border-primary-500 bg-primary-100 text-primary-700 dark:bg-primary-900/40 dark:text-primary-300'
                      : 'border-grey-200 text-grey-500 dark:border-grey-700'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {value.frequency === 'monthly' && (
        <label className={labelCls}>
          Tag im Monat
          <input
            type="number"
            min={1}
            max={31}
            className={selectCls}
            value={value.bymonthday}
            onChange={(e) =>
              patch({ bymonthday: Math.min(31, Math.max(1, parseInt(e.target.value, 10) || 1)) })
            }
          />
        </label>
      )}

      <div className="grid grid-cols-1 gap-md sm:grid-cols-2">
        <label className={labelCls}>
          Zeitzone
          <select
            className={selectCls}
            value={value.timezone}
            onChange={(e) => patch({ timezone: e.target.value })}
          >
            {TIMEZONES.map((tz) => (
              <option key={tz.value} value={tz.value}>
                {tz.label}
              </option>
            ))}
          </select>
        </label>
        <label className={labelCls}>
          Lieferung
          <select
            className={selectCls}
            value={value.delivery}
            onChange={(e) => patch({ delivery: e.target.value as RecurringTaskDelivery })}
          >
            {(['document', 'thread'] as const).map((d) => (
              <option key={d} value={d}>
                {DELIVERY_LABEL[d]}
              </option>
            ))}
          </select>
        </label>
      </div>

      {value.delivery === 'thread' && (
        <label className="flex items-center gap-sm text-sm font-medium">
          <input
            type="checkbox"
            className="h-4 w-4"
            checked={value.continueThread}
            onChange={(e) => patch({ continueThread: e.target.checked })}
          />
          <span>
            Immer im selben Chat weiterschreiben. Der nächste Lauf liest mit, was du dort antwortest
            (z. B. „Lass Sport ab jetzt weg“).
          </span>
        </label>
      )}

      <label className="flex items-center gap-sm text-sm font-medium">
        <input
          type="checkbox"
          className="h-4 w-4"
          checked={value.emailNotify}
          onChange={(e) => patch({ emailNotify: e.target.checked })}
        />
        Zusätzlich per E-Mail benachrichtigen
      </label>

      <label className="flex items-center gap-sm text-sm font-medium">
        <input
          type="checkbox"
          className="h-4 w-4"
          checked={value.allowWrites}
          onChange={(e) => patch({ allowWrites: e.target.checked })}
        />
        <span>
          Schreibzugriffe im Lauf erlauben (z. B. Karten auf einem Board anlegen). Löschen und
          Teilen bleiben immer verweigert.
        </span>
      </label>
    </div>
  );
}
