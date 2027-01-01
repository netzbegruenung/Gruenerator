import { describe, expect, it } from 'vitest';

import {
  chatPartGroupBy,
  isStandaloneToolCall,
  selectToolRunState,
  toolRunView,
  type GroupablePart,
} from './toolRunGrouping';

function card(toolName: string, parentId = 'run-1'): GroupablePart {
  return { type: 'tool-call', toolName, parentId };
}

const text: GroupablePart = { type: 'text' };

/** The view of the run at `indices`, as a `group-tool` node would see it. */
function view(parts: GroupablePart[], indices: number[], running: boolean) {
  return toolRunView(selectToolRunState(parts, indices, running));
}

describe('chatPartGroupBy', () => {
  it('groups ordinary tool calls and text, leaves reasoning ungrouped', () => {
    expect(chatPartGroupBy(card('create_document'))).toEqual(['group-tool']);
    expect(chatPartGroupBy(text)).toEqual(['group-text']);
    expect(chatPartGroupBy({ type: 'reasoning' })).toEqual([]);
  });

  it('keeps interactive and result cards out of every run', () => {
    for (const name of ['ask_human', 'mcp_tool_grant', 'sharepic', 'research']) {
      expect(isStandaloneToolCall(card(name))).toBe(true);
      expect(chatPartGroupBy(card(name))).toEqual([]);
    }
  });

  it('keeps an approval-gated call standalone, decided or not', () => {
    expect(chatPartGroupBy({ ...card('create_document'), approval: { id: 'x' } })).toEqual([]);
    expect(
      chatPartGroupBy({ ...card('create_document'), approval: { id: 'x', approved: true } })
    ).toEqual([]);
  });
});

describe('toolRunView', () => {
  it('leaves a single card alone', () => {
    expect(view([card('create_document')], [0], true).mode).toBe('passthrough');
  });

  it('collects a streaming run of two under a live header', () => {
    const parts = [card('create_document'), card('generate_image')];
    const v = view(parts, [0, 1], true);
    expect(v.mode).toBe('live-header');
    expect(v.headerLabel).not.toBe('');
  });

  it('collapses a finished long run', () => {
    const parts = [0, 1, 2, 3].map(() => card('create_document'));
    expect(view(parts, [0, 1, 2, 3], false).mode).toBe('collapsed');
  });

  it('does not treat a finished short run as streaming', () => {
    const parts = [card('create_document'), card('generate_image')];
    expect(view(parts, [0, 1], false).mode).toBe('passthrough');
  });

  it('does not collect cards from different parents', () => {
    const parts = [card('create_document', 'run-1'), card('generate_image', 'run-2')];
    expect(view(parts, [0, 1], true).mode).toBe('passthrough');
  });

  it('counts only the cards that render, but keeps them in the run', () => {
    const parts = [card('create_document'), card('web_search'), card('create_document')];
    const v = view(parts, [0, 1, 2], true);
    expect(v.mode).toBe('live-header');
    expect(v.headerLabel).toMatch(/^2 /);
  });

  it('drops group chrome when only one visible card remains', () => {
    const parts = [card('create_document'), card('web_search')];
    expect(view(parts, [0, 1], true).mode).toBe('passthrough');
  });

  it('treats a run that is no longer the message tail as finished', () => {
    const parts = [card('create_document'), card('generate_image'), text];
    expect(view(parts, [0, 1], true).mode).toBe('passthrough');
  });
});
