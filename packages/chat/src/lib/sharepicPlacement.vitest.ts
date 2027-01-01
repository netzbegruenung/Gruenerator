import { describe, expect, it } from 'vitest';

import { lastSharepicToolCallId, selectSharepicPreamble } from './sharepicPlacement';

const text = (t: string) => ({ type: 'text', text: t });
const call = (toolName: string, toolCallId: string) => ({
  type: 'tool-call',
  toolName,
  toolCallId,
});

describe('lastSharepicToolCallId', () => {
  it('names the last sharepic call, ignoring other tools', () => {
    const parts = [call('sharepic', 'a'), call('websuche', 'b'), call('sharepic', 'c'), text('x')];
    expect(lastSharepicToolCallId(parts)).toBe('c');
  });

  it('is null without a sharepic call — edit_sharepic does not count', () => {
    expect(lastSharepicToolCallId([call('edit_sharepic', 'a'), text('x')])).toBeNull();
  });
});

describe('selectSharepicPreamble', () => {
  const parts = [
    text('Ich gestalte es im quadratischen Format. '),
    call('sharepic', 'a'),
    text('Hier ist dein Sharepic.'),
  ];

  it('folds the prose before the first sharepic call once the turn is done', () => {
    expect(selectSharepicPreamble(parts, false)).toEqual({
      text: 'Ich gestalte es im quadratischen Format.',
      beforeIndex: 1,
    });
  });

  it('keeps the sentence visible while the picture is still drawing', () => {
    expect(selectSharepicPreamble(parts, true)).toBeNull();
  });

  it('folds nothing when the model wrote nothing before the call', () => {
    expect(
      selectSharepicPreamble([text(''), call('sharepic', 'a'), text('Fertig.')], false)
    ).toBeNull();
  });

  it('folds nothing on a turn without a sharepic call', () => {
    expect(selectSharepicPreamble([text('Antwort'), call('websuche', 'a')], false)).toBeNull();
  });
});
