import { decodeSiteDraft } from '@gruenerator/contracts/site-ydoc';
import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../hooks/useChatbots', () => ({ useChatbots: () => ({ available: false }) }));
vi.mock('../../SitesContext', () => ({
  useAuth: () => ({ user: { id: 'u1', locale: 'de-DE' } }),
}));

import { BASE_DRAFT, blocksOf } from '../../draft/testDoc';
import { useEditorStore } from '../../stores/editorStore';
import { renderWithDraft } from '../../test/renderWithDraft';

import { BlockPicker } from './BlockPicker';

const first = blocksOf(BASE_DRAFT)[0]!;
// The page lives in a frame, as in the editor: presses and scrolls there are not this window's.
let frame: HTMLIFrameElement;
const frameDoc = () => frame.contentDocument!;
const setup = () => renderWithDraft(<BlockPicker doc={frameDoc()} />);
const plus = () => frameDoc().querySelector('button')!;
const openPicker = () => act(() => useEditorStore.getState().insertAfter(first.id));
const scrollTo = (y: number) => {
  Object.defineProperty(frame.contentWindow!, 'scrollY', { value: y, configurable: true });
  fireEvent.scroll(frame.contentWindow!);
};
const picker = () => screen.queryByRole('dialog', { name: 'Bausteine' });

describe('BlockPicker', () => {
  beforeEach(() => {
    frame = document.createElement('iframe');
    document.body.append(frame);
    frameDoc().body.innerHTML = `<button data-editor-plus="${first.id}">+</button><p>Seite</p>`;
  });
  afterEach(() => {
    frame.remove();
    useEditorStore.setState({
      selection: null,
      elementPanel: null,
      sidebarTab: null,
      insertTarget: null,
    });
  });

  it('opens at the „+“ and adds the block right below it, with its form', async () => {
    const { user, ydoc } = setup();
    expect(picker()).toBeNull();
    openPicker();
    expect(picker()).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Zitat/ }));
    const added = blocksOf(decodeSiteDraft(ydoc))[1];
    expect(added?.type).toBe('quote');
    expect(picker()).toBeNull();
    expect(useEditorStore.getState()).toMatchObject({
      selection: { blockId: added?.id },
      elementPanel: 'details',
    });
  });

  it('closes with Escape, back on the „+“', async () => {
    const { user } = setup();
    openPicker();
    await user.keyboard('{Escape}');
    expect(picker()).toBeNull();
    expect(frameDoc().activeElement).toBe(plus());
  });

  it('closes on a press or scroll in the page, but not on a press on a „+“', () => {
    setup();
    openPicker();
    fireEvent.pointerDown(plus());
    expect(picker()).toBeInTheDocument();
    fireEvent.pointerDown(frameDoc().querySelector('p')!);
    expect(picker()).toBeNull();
    openPicker();
    // The tail of a scroll that was still running when „+“ was pressed.
    scrollTo(20);
    expect(picker()).toBeInTheDocument();
    scrollTo(200);
    expect(picker()).toBeNull();
  });
});
