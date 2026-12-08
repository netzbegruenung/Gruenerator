import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { CitationList } from './citation-list';

import type { SerializableCitation } from './schema';

const citations: SerializableCitation[] = [1, 2, 3].map((n) => ({
  id: `c-${n}`,
  href: `https://quelle${n}.example/artikel`,
  title: `Quelle ${n}`,
}));

describe('CitationList overflow', () => {
  it.each(['default', 'inline'] as const)(
    'opens the hidden sources from the keyboard, moves focus into them and closes with Escape (%s)',
    async (variant) => {
      const user = userEvent.setup();
      render(<CitationList id="list" citations={citations} maxVisible={1} variant={variant} />);

      const more = screen.getByRole('button', { name: /\+2 weitere/ });
      more.focus();
      await user.keyboard('{Enter}');

      const hidden = await screen.findByRole('button', { name: /Quelle 2/ });
      expect(hidden).toHaveFocus();

      await user.keyboard('{Escape}');
      expect(screen.queryByRole('button', { name: /Quelle 2/ })).not.toBeInTheDocument();
    }
  );
});
