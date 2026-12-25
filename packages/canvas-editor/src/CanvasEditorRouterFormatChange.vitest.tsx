import { render, waitFor } from '@testing-library/react';
import { useEffect } from 'react';
import { beforeAll, describe, expect, it, vi } from 'vitest';

const seen = { mounts: 0, unmounts: 0, maxPages: null as number | null };

vi.mock('./components/CanvasEditor', () => ({
  CanvasEditor: (props: { maxPages: number }) => {
    seen.maxPages = props.maxPages;
    useEffect(() => {
      seen.mounts += 1;
      return () => {
        seen.unmounts += 1;
      };
    }, []);
    return null;
  },
}));

import { ControllableCanvasWrapper } from './CanvasEditorRouter';

import { loadCanvasConfig } from '@ggraphic/editor/config';

const wrapper = (formatId: string) => (
  <ControllableCanvasWrapper
    type="freeform"
    formatId={formatId}
    initialState={{}}
    onExport={vi.fn()}
    onCancel={vi.fn()}
  />
);

describe('ControllableCanvasWrapper bei neuem Format', () => {
  beforeAll(async () => {
    await loadCanvasConfig('freeform');
  }, 120_000);

  // „Größe ändern" setzt das Format im laufenden Editor. Ein Abbau des Editors während des
  // Config-Nachladens zerstört seinen Seiten-Verlauf, und die Änderung ließe sich nicht zurücknehmen.
  it('behält den Editor gemountet und reicht die neue Config nach', async () => {
    const { rerender } = render(wrapper('post-portrait'));
    await waitFor(() => expect(seen.maxPages).toBe(10), { timeout: 5000 });

    rerender(wrapper('slide-16-9'));
    await waitFor(() => expect(seen.maxPages).toBe(60), { timeout: 5000 });

    expect(seen.mounts).toBe(1);
    expect(seen.unmounts).toBe(0);
  });
});
