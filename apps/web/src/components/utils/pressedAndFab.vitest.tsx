import { Button, Fab, Toggle, ToggleGroup, ToggleGroupItem } from '@gruenerator/ui';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { axe } from '../../test-utils';

/**
 * WCAG 1.4.1 / 1.4.11: a pressed state and a status dot must not rest on colour
 * alone. jsdom computes no CSS, so these read the classes the shared components
 * emit: the pressed state carries an inset ring (a shape), not only a new `bg-*`.
 */
describe('pressed state beyond background colour', () => {
  it('Toggle: on carries an inset ring that off does not', () => {
    render(
      <>
        <Toggle pressed aria-label="an" />
        <Toggle pressed={false} aria-label="aus" />
      </>
    );
    const on = screen.getByRole('button', { name: 'an' });
    expect(on).toHaveAttribute('data-state', 'on');
    expect(on.className).toContain('data-[state=on]:inset-ring-1');
    expect(on.className).toContain('data-[state=on]:inset-ring-current');
    expect(screen.getByRole('button', { name: 'aus' })).toHaveAttribute('data-state', 'off');
  });

  it('ToggleGroupItem inherits the cue from the shared variant', () => {
    render(
      <ToggleGroup type="single" value="a" aria-label="Wahl">
        <ToggleGroupItem value="a">A</ToggleGroupItem>
        <ToggleGroupItem value="b">B</ToggleGroupItem>
      </ToggleGroup>
    );
    expect(screen.getByRole('radio', { name: 'A' }).className).toContain(
      'data-[state=on]:inset-ring-1'
    );
  });

  it('Button with aria-pressed carries the ring cue', () => {
    render(
      <Button aria-pressed="true" variant="ghost">
        x
      </Button>
    );
    expect(screen.getByRole('button', { name: 'x' }).className).toContain(
      'aria-pressed:inset-ring-1'
    );
  });
});

describe('Fab status dot', () => {
  it('hides the dot from AT and puts the state in the name', async () => {
    const { container } = render(
      <Fab icon={<span />} showDot dotLabel="Verbindung getrennt" aria-label="Seitenleiste" />
    );
    const button = screen.getByRole('button', { name: 'Seitenleiste, Verbindung getrennt' });
    const dot = container.querySelector('[data-slot="fab-dot"]');
    expect(dot).toHaveAttribute('aria-hidden', 'true');
    // non-colour cue: a glyph, not just a red dot
    expect(dot).toHaveTextContent('!');
    expect(await axe(container)).toHaveNoViolations();
    expect(button).toBeInTheDocument();
  });

  it('keeps the plain name when there is no dot', () => {
    render(<Fab icon={<span />} dotLabel="Verbindung getrennt" aria-label="Seitenleiste" />);
    expect(screen.getByRole('button', { name: 'Seitenleiste' })).toBeInTheDocument();
  });
});
