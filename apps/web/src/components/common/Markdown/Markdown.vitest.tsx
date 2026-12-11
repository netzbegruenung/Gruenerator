import remarkGfm from 'remark-gfm';
import { describe, expect, it } from 'vitest';

import { Markdown } from './Markdown';

import { render, screen } from '@/test-utils';

const TABLE = '## Haushalt 2026\n\n| Posten | Ansatz |\n| --- | --- |\n| Personal | 12.500 |\n';

describe('Markdown', () => {
  it('renders pipe tables as a table with remark-gfm (document view of spreadsheets)', async () => {
    render(<Markdown remarkPlugins={[remarkGfm]}>{TABLE}</Markdown>);
    expect(await screen.findByRole('table')).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: 'Posten' })).toBeTruthy();
    expect(screen.getByRole('cell', { name: '12.500' })).toBeTruthy();
  });

  it('leaves pipe tables as text without the plugin', async () => {
    render(<Markdown>{TABLE}</Markdown>);
    expect(await screen.findByRole('heading', { name: 'Haushalt 2026' })).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });
});
