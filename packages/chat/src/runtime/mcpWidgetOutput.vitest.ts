import { describe, expect, it } from 'vitest';

import { toMcpWidgetOutput } from './mcpWidgetOutput';

const weather = { location: 'Berlin', temperature: 3 };

describe('toMcpWidgetOutput', () => {
  it('returns structuredContent from uiResource and the text content', () => {
    expect(
      toMcpWidgetOutput({
        content: 'Berlin: 3 °C, bewölkt',
        ok: true,
        summary: 'Wetter geladen',
        uiResource: {
          serverKey: 'wetter',
          toolName: 'forecast',
          uri: 'ui://wetter/forecast',
          structuredContent: weather,
        },
      })
    ).toEqual({
      content: [{ type: 'text', text: 'Berlin: 3 °C, bewölkt' }],
      structuredContent: weather,
    });
  });

  it('returns undefined for a result without uiResource', () => {
    expect(toMcpWidgetOutput({ content: 'x', ok: true })).toBeUndefined();
    expect(toMcpWidgetOutput(undefined)).toBeUndefined();
    expect(toMcpWidgetOutput('text')).toBeUndefined();
  });

  it('does not include fields other than content and structuredContent', () => {
    const output = toMcpWidgetOutput({
      content: 'x',
      ok: true,
      summary: 's',
      uiResource: { uri: 'ui://a', serverKey: 'bahn', toolName: 't' },
    });
    expect(output).toEqual({ content: [{ type: 'text', text: 'x' }] });
  });
});
