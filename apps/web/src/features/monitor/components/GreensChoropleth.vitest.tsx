import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DeutschlandMap } from './GreensChoropleth';

function square(name: string, x: number, y: number) {
  return {
    type: 'Feature',
    properties: { name },
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [x, y],
          [x, y + 1],
          [x + 1, y + 1],
          [x + 1, y],
          [x, y],
        ],
      ],
    },
  };
}

const geo = {
  type: 'FeatureCollection',
  features: [square('Bayern', 11, 48), square('Berlin', 13, 52)],
};

const values = { Bayern: { v: 14, date: '01.12.2026' }, Berlin: { v: 20 } };

afterEach(() => vi.unstubAllGlobals());

async function renderMap() {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve({ json: () => Promise.resolve(geo) }))
  );
  const view = render(<DeutschlandMap values={values} />);
  await screen.findByRole('button', { name: 'Als Tabelle zeigen' });
  return view;
}

describe('GreensChoropleth', () => {
  it('offers every value as a table for keyboard and screen-reader users (WCAG 2.1.1)', async () => {
    const user = userEvent.setup();
    await renderMap();
    await user.click(screen.getByRole('button', { name: 'Als Tabelle zeigen' }));

    const region = screen.getByRole('region', { name: /Grüne je Bundesland/ });
    expect(region).toHaveTextContent('Bayern');
    expect(screen.getByRole('rowheader', { name: 'Bayern' })).toBeInTheDocument();
    expect(screen.getByRole('rowheader', { name: 'Berlin' })).toBeInTheDocument();
    expect(region).toHaveTextContent('01.12.2026');
  });

  it('keeps the tooltip while the pointer moves onto it and hides it with Escape (WCAG 1.4.13)', async () => {
    const { container } = await renderMap();
    const bayern = container.querySelectorAll(
      'path[stroke="var(--map-stroke)"]'
    )[0] as SVGPathElement;

    fireEvent.mouseEnter(bayern);
    expect(screen.getByTestId('map-tooltip')).toHaveTextContent('Bayern');

    fireEvent.mouseLeave(bayern);
    fireEvent.mouseEnter(screen.getByTestId('map-tooltip'));
    await new Promise((r) => setTimeout(r, 250));
    expect(screen.getByTestId('map-tooltip')).toBeInTheDocument();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId('map-tooltip')).not.toBeInTheDocument();
  });
});
