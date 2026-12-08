import { DndContext } from '@dnd-kit/core';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { GanttFeatureDragHelper } from './index';

function renderHandle() {
  render(
    <DndContext>
      <GanttFeatureDragHelper date={new Date(2026, 0, 5)} direction="left" featureId="f1" />
    </DndContext>
  );
  return screen.getByLabelText('Startdatum anpassen');
}

// WCAG 1.4.13: the date bubble shown on hover must be dismissible.
describe('GanttFeatureDragHelper date bubble', () => {
  it('appears on hover and hides with Escape while the pointer stays', () => {
    const handle = renderHandle();
    expect(screen.queryByText('Jan 05, 2026')).not.toBeInTheDocument();

    fireEvent.pointerEnter(handle);
    expect(screen.getByText('Jan 05, 2026')).toBeInTheDocument();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByText('Jan 05, 2026')).not.toBeInTheDocument();
  });

  it('disappears when the pointer leaves the handle', () => {
    const handle = renderHandle();
    fireEvent.pointerEnter(handle);
    fireEvent.pointerLeave(handle);
    expect(screen.queryByText('Jan 05, 2026')).not.toBeInTheDocument();
  });
});
