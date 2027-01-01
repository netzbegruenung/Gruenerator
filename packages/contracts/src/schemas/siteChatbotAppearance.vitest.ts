import { describe, expect, it } from 'vitest';

import {
  DEFAULT_SITE_CHATBOT_APPEARANCE,
  SITE_CHATBOT_ACCENTS,
  siteChatbotSettingsSchema,
  defaultSiteChatbotSettings,
} from './siteChatbot.js';

/** WCAG 2.x relative luminance of `#rrggbb`. */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const contrastWithWhite = (hex: string) => 1.05 / (luminance(hex) + 0.05);

describe('chatbot appearance', () => {
  it.each(Object.entries(SITE_CHATBOT_ACCENTS))(
    'accent %s carries white text at 4.5:1 and reads as text on white',
    (_key, { color }) => {
      expect(contrastWithWhite(color)).toBeGreaterThanOrEqual(4.5);
    }
  );

  it('fills the defaults when a client sends no appearance', () => {
    const { appearance: _drop, ...old } = defaultSiteChatbotSettings('Anna');
    expect(siteChatbotSettingsSchema.parse(old).appearance).toEqual(
      DEFAULT_SITE_CHATBOT_APPEARANCE
    );
    expect(DEFAULT_SITE_CHATBOT_APPEARANCE).toEqual({
      accent: null,
      launcher_label: '',
      launcher_side: 'right',
      launcher_bubble: false,
    });
  });
});

describe('the chat app follows the accents', () => {
  it('bot.css sets every accent to its colour', async () => {
    const { readFile } = await import('node:fs/promises');
    const css = await readFile(
      new URL('../../../../apps/gruen-o-mat/src/bot/bot.css', import.meta.url),
      'utf8'
    );
    for (const [key, { color }] of Object.entries(SITE_CHATBOT_ACCENTS)) {
      const rule = new RegExp(
        `\\[data-accent='${key}'\\]:not\\(\\[data-theme='dark'\\]\\) \\{\\s*--bot-accent: ${color};`
      );
      expect(css).toMatch(rule);
    }
  });
});
