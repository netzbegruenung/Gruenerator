import { within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { StudioSection } from './StudioSection';

import { renderWithProviders, screen } from '@/test-utils';

describe('StudioSection', () => {
  it('places one Office card between Sharepics and the video editor and links to Workplace', () => {
    renderWithProviders(<StudioSection />);
    const section = within(screen.getByRole('region', { name: 'Gestalte grüne Inhalte' }));
    expect(
      section.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)
    ).toEqual(['Sharepics im Chat', 'Dein Office', expect.stringContaining('Video-Editor')]);
    expect(section.getByRole('link', { name: 'Zum Workplace' })).toHaveAttribute(
      'href',
      '/workplace'
    );
  });
});
