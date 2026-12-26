import deLocale from '@fullcalendar/react/locales/de';
import { describe, expect, it } from 'vitest';

import { render, screen } from '../../../test-utils';

import { EventCalendar } from './event-calendar';

describe('EventCalendar', () => {
  it('shows an event in the requested time zone and locale', async () => {
    render(
      <EventCalendar
        initialView="listWeek"
        initialDate="2027-01-12"
        timeZone="Europe/Berlin"
        locale={deLocale}
        events={[{ title: 'Vorstand', start: '2027-01-12T17:00:00Z' }]}
      />
    );

    expect(await screen.findByText('Vorstand')).toBeVisible();
    expect(screen.getByText(/18:00/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Diese Woche' })).toBeVisible();
  });
});
