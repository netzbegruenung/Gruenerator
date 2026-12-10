/**
 * The accessibility statement promises the "Seitenelemente" list in the
 * canvas editor; since ggraphic alpha.34 the shell only shows it when
 * `showPageElements` is set, so the Grünerator wrapper must pass it.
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
  it('turns the page elements list on by default', () => {
    render(<CanvasEditor {...({ configId: 'freeform' } as unknown as Props)} />);
    expect(shellProps.at(-1)?.showPageElements).toBe(true);
  });

  it('lets a caller opt out', () => {
    render(
      <CanvasEditor {...({ configId: 'freeform', showPageElements: false } as unknown as Props)} />
    );
    expect(shellProps.at(-1)?.showPageElements).toBe(false);
  });
});
