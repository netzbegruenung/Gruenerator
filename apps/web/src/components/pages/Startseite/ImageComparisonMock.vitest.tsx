import { describe, expect, it, vi } from 'vitest';

import { axe, renderWithProviders as render, screen, userEvent } from '../../../test-utils';

import ImageComparisonMock from './ImageComparisonMock';

describe('ImageComparisonSlider (WCAG 2.1.1, 2.5.7, 4.1.2)', () => {
  it('is a named, focusable slider that moves with the keyboard', async () => {
    render(<ImageComparisonMock />);
    const slider = screen.getByRole('slider', { name: 'Vorher-nachher-Regler' });
    expect(slider).toHaveAttribute('tabindex', '0');
    expect(slider).toHaveAttribute('aria-valuenow', '50');

    slider.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(slider).toHaveAttribute('aria-valuenow', '52');
    await userEvent.keyboard('{End}');
    expect(slider).toHaveAttribute('aria-valuenow', '100');
    await userEvent.keyboard('{Home}');
    expect(slider).toHaveAttribute('aria-valuenow', '0');
  });

  it('a single press sets the position, no dragging needed', () => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      width: 200,
    } as DOMRect);
    const { container } = render(<ImageComparisonMock />);
    const slider = screen.getByRole('slider', { name: 'Vorher-nachher-Regler' });
    const root = container.querySelector('.select-none') as HTMLElement;
    root.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: 150 }));
    return vi.waitFor(() => expect(slider).toHaveAttribute('aria-valuenow', '75'));
  });

  it('has no axe violations', async () => {
    const { container } = render(<ImageComparisonMock />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
