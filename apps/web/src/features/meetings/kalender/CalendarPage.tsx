import { isoDaySchema, type CalendarView } from '@gruenerator/contracts';
import {
  FloatingEditorHeader,
  FloatingPill,
  PillButton,
  PillTitle,
} from '@gruenerator/shared/components/EditorChrome';
import { WidgetNote } from '@gruenerator/ui';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { FiArrowLeft } from 'react-icons/fi';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';

import withAuthRequired from '../../../components/common/LoginRequired/withAuthRequired';
import { CALENDAR_PATH } from '../paths';

import { CalendarSurface } from './CalendarSurface';
import { berlinDay, loadCalendar } from './loadCalendar';

/** What the address calls the views. */
const VIEW_BY_NAME: Record<string, string> = {
  tag: 'timeGridDay',
  woche: 'timeGridWeek',
  monat: 'dayGridMonth',
  liste: 'listWeek',
};

const connectorHint = ({ connected }: CalendarView) =>
  connected?.length === 0 && (
    <WidgetNote>
      <Link to="/settings/konnektoren" className="text-foreground underline">
        Verbinde deinen Kalender, um auch diese Termine zu sehen.
      </Link>
    </WidgetNote>
  );

/** „Mein Kalender“ on the whole page, with view and date in the address. */
function CalendarPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  // Read once; afterwards the calendar leads and the address follows.
  const [initial] = useState(() => {
    const date = isoDaySchema.safeParse(params.get('datum'));
    return {
      view:
        VIEW_BY_NAME[params.get('ansicht') ?? ''] ??
        VIEW_BY_NAME[window.matchMedia('(min-width: 768px)').matches ? 'woche' : 'liste'],
      date: date.success ? date.data : null,
    };
  });
  const [shown, setShown] = useState<{ ansicht: string; datum: string } | null>(null);
  const onShow = useCallback((view: string, date: Date) => {
    const ansicht = Object.keys(VIEW_BY_NAME).find((name) => VIEW_BY_NAME[name] === view);
    if (ansicht) setShown({ ansicht, datum: berlinDay(date) });
  }, []);

  // Only when the calendar moves: on the way to another page this one must not write.
  const written = useRef<typeof shown>(null);
  useEffect(() => {
    if (!shown || written.current === shown) return;
    written.current = shown;
    if (params.get('ansicht') === shown.ansicht && params.get('datum') === shown.datum) return;
    setParams(shown, { replace: true });
  }, [shown, params, setParams]);

  const header = (filters: ReactNode) => (
    <>
      <div className="-mx-4">
        <FloatingEditorHeader
          inline
          start={
            <FloatingPill className="min-w-0">
              {/* Not one step back in history: writing the address counts as a step too. */}
              <PillButton
                aria-label="Zurück zur Kalender-Liste"
                onClick={() => void navigate(CALENDAR_PATH)}
              >
                <FiArrowLeft />
              </PillButton>
              <PillTitle title="Mein Kalender" />
            </FloatingPill>
          }
        />
      </div>
      <div className="mb-2">{filters}</div>
    </>
  );

  return (
    <div className="flex h-dvh flex-col overflow-y-auto bg-background px-4 pb-4 max-md:px-2 max-md:pb-2">
      <CalendarSurface
        queryKey="calendar"
        load={loadCalendar}
        initialView={initial.view}
        initialDate={initial.date}
        onShow={onShow}
        header={header}
        hint={connectorHint}
      />
    </div>
  );
}

export default withAuthRequired(CalendarPage, { title: 'Mein Kalender' });
