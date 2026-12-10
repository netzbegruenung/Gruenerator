/**
 * "Seitenelemente" are off unless the person turned them on in
 * Einstellungen → Allgemein → Bedienungshilfen; the host passes the setting
 * as `showPageElements`, and the Grünerator wrapper must not override it.
 */
import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const shellProps: Array<Record<string, unknown>> = [];

vi.mock('@ggraphic/editor/shell', () => ({
  CanvasEditorShell: (props: Record<string, unknown>) => {
    shellProps.push(props);
    return null;
  },
}));
vi.mock('./grueneratorEditorShell', () => ({}));

const { CanvasEditor } = await import('./index');

// The shell is mocked, so only the props this test reads matter.
type Props = Parameters<typeof CanvasEditor>[0];

describe('CanvasEditor', () => {
  it('leaves the page elements list off by default', () => {
    render(<CanvasEditor {...({ configId: 'freeform' } as unknown as Props)} />);
    expect(shellProps.at(-1)?.showPageElements).toBeUndefined();
  });

  it('passes the setting through', () => {
    render(
      <CanvasEditor {...({ configId: 'freeform', showPageElements: true } as unknown as Props)} />
    );
    expect(shellProps.at(-1)?.showPageElements).toBe(true);
  });
});
