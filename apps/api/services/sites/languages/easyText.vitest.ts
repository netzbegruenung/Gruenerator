import { describe, expect, it } from 'vitest';

import { easyTextOf } from './easyText.js';

const plain = (markdown: string) =>
  (easyTextOf(markdown).content.content ?? []).map((block) =>
    (block.content ?? []).map((node) => (node.type === 'hardBreak' ? '|' : node.text)).join('')
  );

describe('easyTextOf', () => {
  it('keeps gender stars, in the heading too', () => {
    const { title, content } = easyTextOf(
      '# Für Bürger*innen und Wähler*innen\n\nFür alle Bürger*innen und Wähler*innen.'
    );
    expect(title).toBe('Für Bürger*innen und Wähler*innen');
    expect(content.content).toEqual([
      {
        type: 'paragraph',
        content: [{ type: 'text', text: 'Für alle Bürger*innen und Wähler*innen.' }],
      },
    ]);
  });

  it('still reads bold and italic', () => {
    const { title, content } = easyTextOf('# **Anna**\n\nDas ist *sehr* **wichtig**.');
    expect(title).toBe('Anna');
    expect(content.content?.[0]?.content?.filter((node) => node.marks).length).toBe(2);
  });

  it('gives a sentence that starts with bold text its own line', () => {
    expect(plain('Ich bin Anna.\n**Wichtig:** Gehen Sie wählen.')).toEqual([
      'Ich bin Anna.|Wichtig: Gehen Sie wählen.',
    ]);
  });

  it('leaves lists alone', () => {
    const { content } = easyTextOf('Das will ich:\n- Bäume\n* Busse');
    expect(content.content?.map((block) => block.type)).toEqual([
      'paragraph',
      'bulletList',
      'bulletList',
    ]);
  });
});
