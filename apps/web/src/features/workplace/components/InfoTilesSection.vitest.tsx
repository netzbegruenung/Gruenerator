import { DOKU_URL, MCP_GUIDE_URL } from '@gruenerator/shared/links';
import { describe, expect, it } from 'vitest';

import { InfoTilesSection } from './InfoTilesSection';

import { axe, renderWithProviders, screen } from '@/test-utils';

describe('InfoTilesSection', () => {
  it('links the five tiles under one heading and passes axe', async () => {
    const { container } = renderWithProviders(<InfoTilesSection />);
    expect(screen.getByRole('region', { name: 'Alles Weitere' })).toBeInTheDocument();
    const hrefs = screen.getAllByRole('link').map((link) => link.getAttribute('href'));
    expect(hrefs).toEqual([DOKU_URL, '/transparenz', '/apps', MCP_GUIDE_URL, '/datenschutz']);
    expect(screen.getByRole('link', { name: 'Apps' })).toHaveAttribute('href', '/apps');
    expect(await axe(container)).toHaveNoViolations();
  });

  it('opens the two documentation links in a new tab and says so', () => {
    renderWithProviders(<InfoTilesSection />);
    for (const [name, href] of [
      [/^Dokumentation.*öffnet in neuem Tab/, DOKU_URL],
      [/^MCP-Server.*öffnet in neuem Tab/, MCP_GUIDE_URL],
    ] as const) {
      const link = screen.getByRole('link', { name });
      expect(link).toHaveAttribute('href', href);
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    }
    // Every other tile stays in the app.
    expect(document.querySelectorAll('a[target="_blank"]')).toHaveLength(2);
  });
});
