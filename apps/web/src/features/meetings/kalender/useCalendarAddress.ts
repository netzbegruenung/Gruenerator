import { isoDaySchema } from '@gruenerator/contracts';
import { berlinDay } from '@gruenerator/shared/utils';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

/** What the address calls the views. */
const VIEW_BY_NAME: Record<string, string> = {
  tag: 'timeGridDay',
  woche: 'timeGridWeek',
  monat: 'dayGridMonth',
  jahr: 'multiMonthYear',
  liste: 'listWeek',
};

/** The day of the mini month is one of the browser, the calendar's is `YYYY-MM-DD`. */
export const toLocalDate = (day: string) => new Date(`${day}T00:00`);

/** View, date and opened appointment of the page, as its address holds them. */
export function useCalendarAddress() {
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
  /** The month the mini month shows; it follows the calendar and can be leafed on its own. */
  const [month, setMonth] = useState(() => toLocalDate(initial.date ?? berlinDay(new Date())));
  const onShow = useCallback((view: string, date: Date) => {
    const ansicht = Object.keys(VIEW_BY_NAME).find((name) => VIEW_BY_NAME[name] === view);
    const datum = berlinDay(date);
    setMonth(toLocalDate(datum));
    if (ansicht) setShown({ ansicht, datum });
  }, []);
  const shownDay = () => shown?.datum ?? berlinDay(new Date());

  /** In the address, so a link opens an appointment; opening and closing is no step back. */
  const openedId = params.get('termin');
  const openEvent = (id: string | null) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (id) next.set('termin', id);
        else next.delete('termin');
        return next;
      },
      { replace: true }
    );

  // Only when the calendar moves: on the way to another page this one must not write.
  const written = useRef<typeof shown>(null);
  useEffect(() => {
    if (!shown || written.current === shown) return;
    written.current = shown;
    if (params.get('ansicht') === shown.ansicht && params.get('datum') === shown.datum) return;
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.set('ansicht', shown.ansicht);
        next.set('datum', shown.datum);
        return next;
      },
      { replace: true }
    );
  }, [shown, params, setParams]);

  return { initial, shown, setShown, month, setMonth, onShow, shownDay, openedId, openEvent };
}
