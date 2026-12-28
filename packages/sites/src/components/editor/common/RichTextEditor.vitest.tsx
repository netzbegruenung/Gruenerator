import { decodeSiteDraft, getBlockFragment } from '@gruenerator/contracts/site-ydoc';
import { siteRichTextExtensions } from '@gruenerator/contracts/sites-richtext';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CharacterCount } from '@tiptap/extensions';
import { Editor } from '@tiptap/react';
import { StrictMode } from 'react';
import { describe, expect, it } from 'vitest';

import { BASE_DRAFT, seededDoc, blocksOf } from '../../../draft/testDoc';

const ABOUT = blocksOf(BASE_DRAFT).find((block) => block.type === 'about')!.id;

import RichTextEditor, { CharCounter } from './RichTextEditor';

describe('RichTextEditor', () => {
  it('typing writes into the fragment', async () => {
    const ydoc = seededDoc();
    render(<RichTextEditor fragment={getBlockFragment(ydoc, ABOUT)} maxLength={500} id="about" />);
    const user = userEvent.setup();
    const box = await screen.findByRole('textbox');
    act(() => box.focus());
    await user.keyboard('Hallo Welt');
    expect(JSON.stringify(blocksOf(decodeSiteDraft(ydoc)).find((b) => b.id === ABOUT))).toContain(
      'Hallo Welt'
    );
  });

  it('shows text that arrives in the fragment from elsewhere', async () => {
    const ydoc = seededDoc();
    render(<RichTextEditor fragment={getBlockFragment(ydoc, ABOUT)} maxLength={500} />);
    await screen.findByRole('textbox');
    const source = seededDoc({
      blocks: blocksOf(BASE_DRAFT).map((block) =>
        block.type === 'about'
          ? {
              ...block,
              content: {
                type: 'doc',
                content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Von außen' }] }],
              },
            }
          : block
      ),
    });
    const { applyUpdate, encodeStateAsUpdate } = await import('yjs');
    act(() => {
      applyUpdate(ydoc, encodeStateAsUpdate(source));
    });
    expect(await screen.findByText(/Von außen/)).toBeInTheDocument();
  });

  it.each([
    ['plain', false],
    ['in StrictMode, which builds the editor twice', true],
  ])('counts the text that is there and what is typed (%s)', async (_, strict) => {
    const ydoc = seededDoc({
      blocks: blocksOf(BASE_DRAFT).map((block) =>
        block.type === 'about'
          ? {
              ...block,
              content: {
                type: 'doc',
                content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Ich bin da' }] }],
              },
            }
          : block
      ),
    });
    const editor = (
      <RichTextEditor fragment={getBlockFragment(ydoc, ABOUT)} maxLength={500} id="about" />
    );
    render(strict ? <StrictMode>{editor}</StrictMode> : editor);
    const user = userEvent.setup();
    const box = await screen.findByRole('textbox');
    expect(await screen.findByText('10 / 500 Zeichen')).toBeInTheDocument();
    act(() => box.focus());
    await user.keyboard('Hallo');
    expect(screen.getByText('15 / 500 Zeichen')).toBeInTheDocument();
  });

  it('counts the new editor after the old one was destroyed', () => {
    const make = (text: string) =>
      new Editor({ extensions: [...siteRichTextExtensions, CharacterCount], content: text });
    const old = make('alt');
    const { rerender } = render(<CharCounter editor={old} maxLength={100} />);
    old.destroy();
    rerender(<CharCounter editor={make('neuer Text')} maxLength={100} />);
    expect(screen.getByText('10 / 100 Zeichen')).toBeInTheDocument();
  });

  it('takes no more text at the limit', async () => {
    const ydoc = seededDoc();
    render(<RichTextEditor fragment={getBlockFragment(ydoc, ABOUT)} maxLength={5} id="about" />);
    const user = userEvent.setup();
    const box = await screen.findByRole('textbox');
    act(() => box.focus());
    await user.keyboard('Hallo Welt');
    expect(box.textContent?.length).toBeLessThanOrEqual(5);
  });
});
