import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ChatEditReviewBar } from './ChatEditReviewBar';

describe('ChatEditReviewBar', () => {
  it('„Behalten“ only calls onKeep', () => {
    const onUndo = vi.fn();
    const onKeep = vi.fn();
    render(<ChatEditReviewBar count={2} onUndo={onUndo} onKeep={onKeep} />);
    fireEvent.click(screen.getByRole('button', { name: 'Behalten' }));
    expect(onKeep).toHaveBeenCalledTimes(1);
    expect(onUndo).not.toHaveBeenCalled();
  });

  it('„Rückgängig“ only calls onUndo and names the count', () => {
    const onUndo = vi.fn();
    const onKeep = vi.fn();
    render(<ChatEditReviewBar count={1} onUndo={onUndo} onKeep={onKeep} />);
    expect(screen.getByText(/1 Änderung/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Rückgängig' }));
    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(onKeep).not.toHaveBeenCalled();
  });

  it('offers only „Behalten“ when the undo steps are unknown', () => {
    render(<ChatEditReviewBar count={2} onUndo={null} onKeep={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Rückgängig' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Behalten' })).toBeTruthy();
  });
});
