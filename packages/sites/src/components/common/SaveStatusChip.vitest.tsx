import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';

import { SaveStatusChip } from './SaveStatusChip';

describe('SaveStatusChip', () => {
  it.each([
    ['saving', 'Wird gespeichert …'],
    ['offline', 'Offline – Änderungen bleiben auf diesem Gerät'],
  ] as const)('shows the %s state as visible text', (status, text) => {
    render(<SaveStatusChip status={status} />);
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it('shows nothing once saved', () => {
    const { container } = render(<SaveStatusChip status="saved" />);
    expect(container).toHaveTextContent('');
  });

  it('has no axe violations', async () => {
    const { container } = render(<SaveStatusChip status="offline" />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
