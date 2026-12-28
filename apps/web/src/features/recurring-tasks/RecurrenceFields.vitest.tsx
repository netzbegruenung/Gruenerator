/**
 * „Immer im selben Chat weiterschreiben" ergibt nur bei der Zustellung in den
 * Chat einen Sinn (#6913) und ist für neue Aufgaben aus.
 */
import { DEFAULT_SCHEDULE, type ScheduleState } from '@gruenerator/shared/grueneratoren';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import { renderWithProviders, screen } from '../../test-utils';

import { RecurrenceFields } from './RecurrenceFields';

function Form({ initial }: { initial?: Partial<ScheduleState> }) {
  const [value, setValue] = useState<ScheduleState>({ ...DEFAULT_SCHEDULE, ...initial });
  return <RecurrenceFields value={value} onChange={setValue} />;
}
const option = () => screen.queryByRole('checkbox', { name: /im selben Chat/ });

describe('RecurrenceFields: continue the same chat', () => {
  it('appears only for delivery into a chat and is off by default', async () => {
    const { user } = renderWithProviders(<Form />);
    expect(option()).toBeNull();

    await user.selectOptions(screen.getByLabelText('Lieferung'), 'thread');
    expect(option()).not.toBeChecked();

    await user.click(option()!);
    expect(option()).toBeChecked();
  });

  it('shows a saved choice', () => {
    renderWithProviders(<Form initial={{ delivery: 'thread', continueThread: true }} />);
    expect(option()).toBeChecked();
  });
});

describe('RecurrenceFields: the time', () => {
  it('is picked from a list, and stays when the field is emptied', async () => {
    const { user } = renderWithProviders(<Form initial={{ hour: 9, minute: 0 }} />);
    const time = screen.getByLabelText('Uhrzeit');
    expect(time).toHaveValue('09:00');

    await user.click(time);
    await user.click(await screen.findByRole('option', { name: '09:30' }));
    expect(time).toHaveValue('09:30');

    await user.clear(time);
    await user.tab();
    expect(time).toHaveValue('09:30');
  });
});
