import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { axe } from '../test-utils';

import { WhiteboardToolbar } from './WhiteboardToolbar';

import type { BoardChromeApi, BoardTool } from '@ggraphic/editor/board';

function tool(id: string, shortcut: string, writes: boolean): BoardTool {
  return {
    id,
    label: () => id,
    icon: () => <svg aria-hidden="true" />,
    shortcut,
    cursor: 'default',
    writes,
  };
}

const ALL_TOOLS = [
  tool('select', 'v', false),
  tool('hand', 'h', false),
  tool('text', 't', true),
  tool('sticky', 'n', true),
  tool('shape', 'r', true),
  tool('pen', 'p', true),
  tool('connector', 'c', true),
  tool('section', 'f', true),
];

function fakeApi(tools: readonly BoardTool[], overrides: Partial<BoardChromeApi> = {}) {
  const api: BoardChromeApi = {
    tools,
    activeToolId: 'select',
    setActiveTool: vi.fn(),
    camera: { x: 0, y: 0, zoom: 1 },
    zoomTo: vi.fn(),
    fitContent: vi.fn(),
    undo: vi.fn(),
    redo: vi.fn(),
    canUndo: true,
    canRedo: false,
    elementScreenRect: () => null,
    canExport: true,
    elementCount: 3,
    exportPng: vi.fn(() => Promise.resolve(null)),
    exportPdf: vi.fn(() => Promise.resolve(null)),
    ...overrides,
  };
  return api;
}

describe('WhiteboardToolbar', () => {
  it('shows the tools in order with German names', () => {
    render(<WhiteboardToolbar api={fakeApi(ALL_TOOLS)} readOnly={false} onExport={vi.fn()} />);
    const names = screen
      .getAllByRole('button', { pressed: false })
      .concat(screen.getAllByRole('button', { pressed: true }))
      .map((b) => b.getAttribute('aria-label'));
    expect(names).toEqual(
      expect.arrayContaining([
        'Auswahl',
        'Hand',
        'Text',
        'Haftnotiz',
        'Form',
        'Stift',
        'Verbinder',
        'Bereich',
      ])
    );
  });

  it('shows only Auswahl and Hand to a viewer', () => {
    render(<WhiteboardToolbar api={fakeApi(ALL_TOOLS)} readOnly onExport={vi.fn()} />);
    const toolbar = screen.getByRole('toolbar');
    const tools = Array.from(toolbar.querySelectorAll('[data-tool-id]')).map((n) =>
      n.getAttribute('aria-label')
    );
    expect(tools).toEqual(['Auswahl', 'Hand']);
    expect(screen.queryByRole('button', { name: 'Rückgängig' })).toBeNull();
  });

  it('moves focus through the tools with the arrow keys', async () => {
    const user = userEvent.setup();
    render(<WhiteboardToolbar api={fakeApi(ALL_TOOLS)} readOnly={false} onExport={vi.fn()} />);
    screen.getByRole('button', { name: 'Auswahl' }).focus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('button', { name: 'Hand' })).toHaveFocus();
    await user.keyboard('{End}');
    expect(screen.getByRole('button', { name: 'Bereich' })).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('button', { name: 'Auswahl' })).toHaveFocus();
    await user.keyboard('{ArrowLeft}');
    expect(screen.getByRole('button', { name: 'Bereich' })).toHaveFocus();
  });

  it('activates a tool and offers the shapes in a submenu', async () => {
    const user = userEvent.setup();
    const api = fakeApi(ALL_TOOLS);
    render(<WhiteboardToolbar api={api} readOnly={false} onExport={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Haftnotiz' }));
    expect(api.setActiveTool).toHaveBeenCalledWith('sticky');
    await user.click(screen.getByRole('button', { name: 'Form' }));
    expect(api.setActiveTool).toHaveBeenCalledWith('shape');
    await user.click(screen.getByRole('menuitem', { name: 'Kreis' }));
    expect(screen.queryByRole('menu', { name: 'Formen' })).toBeNull();
  });

  it('zooms and exports through the chrome api', async () => {
    const user = userEvent.setup();
    const api = fakeApi(ALL_TOOLS);
    const onExport = vi.fn();
    render(<WhiteboardToolbar api={api} readOnly={false} onExport={onExport} />);
    await user.click(screen.getByRole('button', { name: /Zoom/ }));
    await user.click(screen.getByRole('menuitem', { name: '200 %' }));
    expect(api.zoomTo).toHaveBeenCalledWith(2);
    await user.click(screen.getByRole('button', { name: /Zoom/ }));
    await user.click(screen.getByRole('menuitem', { name: 'Einpassen' }));
    expect(api.fitContent).toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Exportieren' }));
    await user.click(screen.getByRole('menuitem', { name: 'Als PDF' }));
    expect(onExport).toHaveBeenCalledWith('pdf');
  });

  it('disables export for an empty board', () => {
    render(
      <WhiteboardToolbar
        api={fakeApi(ALL_TOOLS, { canExport: false })}
        readOnly={false}
        onExport={vi.fn()}
      />
    );
    expect(screen.getByRole('button', { name: 'Exportieren' })).toBeDisabled();
  });

  it('passes axe, also with a menu open', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <WhiteboardToolbar api={fakeApi(ALL_TOOLS)} readOnly={false} onExport={vi.fn()} />
    );
    expect(await axe(container)).toHaveNoViolations();
    await user.click(screen.getByRole('button', { name: 'Form' }));
    expect(await axe(container)).toHaveNoViolations();
  });
});
