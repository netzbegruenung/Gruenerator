import { Announcer } from '@gruenerator/ui';
import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { axe } from '../../../../test-utils';

import FormFieldWrapper from './FormFieldWrapper';

describe('FormFieldWrapper error', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('ties the error to the field and announces it once through the announcer', async () => {
    const { container } = render(
      <>
        <Announcer />
        <FormFieldWrapper label="E-Mail" htmlFor="mail" error="Bitte eine E-Mail eintragen.">
          <input id="mail" />
        </FormFieldWrapper>
      </>
    );

    const input = screen.getByLabelText('E-Mail');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    const describedBy = input.getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(describedBy as string)).toHaveTextContent(
      'Bitte eine E-Mail eintragen.'
    );
    expect(container.querySelector('[role="alert"]')).toBeNull();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });
    expect(document.querySelector('[data-announcer="assertive"]')).toHaveTextContent(
      'Bitte eine E-Mail eintragen.'
    );

    vi.useRealTimers();
    expect(await axe(container)).toHaveNoViolations();
  });
});
