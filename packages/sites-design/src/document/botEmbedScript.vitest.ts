// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { botEmbedScript, type BotEmbedInput } from './botEmbedScript.js';

const INPUT: BotEmbedInput = {
  name: 'Frag Anna',
  greeting: 'Hallo!',
  chatUrl: 'https://grsites.de/bot/frag-anna-abc234',
  origins: [window.location.origin],
  accent: 'tanne',
  launcherLabel: '',
  launcherSide: 'right',
  bubble: false,
  theme: 'auto',
  open: false,
};

const run = (overrides: Partial<BotEmbedInput> = {}) =>
  // The script is what a host page loads; running it is the test.
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  new Function(botEmbedScript({ ...INPUT, ...overrides }))();

const shadow = () => document.querySelector('[data-grsites-chatbot]')?.shadowRoot ?? null;

beforeEach(() => {
  document.body.innerHTML = '';
  sessionStorage.clear();
});
afterEach(() => vi.useRealTimers());

describe('embed.js', () => {
  it('does nothing on a domain the owner did not list', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    run({ origins: ['https://anna.de'] });
    expect(shadow()).toBeNull();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('adds one button that opens the chat in a panel with the theme', () => {
    run();
    run();
    expect(document.querySelectorAll('[data-grsites-chatbot]')).toHaveLength(1);
    const root = shadow()!;
    const open = root.querySelector<HTMLButtonElement>('.open')!;
    expect(open.textContent).toBe('Frag Anna');
    expect(root.querySelector('iframe')).toBeNull();
    open.click();
    expect(root.querySelector<HTMLIFrameElement>('iframe')!.src).toBe(
      'https://grsites.de/bot/frag-anna-abc234?theme=auto'
    );
    expect(open.getAttribute('aria-expanded')).toBe('true');
    root
      .querySelector('.wrap')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(root.querySelector<HTMLElement>('.panel')!.hidden).toBe(true);
  });

  it('starts open with open=1 and uses label, side and accent', () => {
    run({ open: true, launcherLabel: 'Frag mich', launcherSide: 'left' });
    const root = shadow()!;
    expect(root.querySelector<HTMLElement>('.panel')!.hidden).toBe(false);
    expect(root.querySelector('.open')!.textContent).toBe('Frag mich');
    const css = root.querySelector('style')!.textContent!;
    expect(css).toContain('left:16px');
    expect(css).toContain('#005538');
  });

  it('shows the bubble after a few seconds, as text only', () => {
    vi.useFakeTimers();
    run({ bubble: true, greeting: '<img src=x onerror=alert(1)>' });
    const bubble = shadow()!.querySelector<HTMLElement>('.bubble')!;
    expect(bubble.hidden).toBe(true);
    vi.advanceTimersByTime(4000);
    expect(bubble.hidden).toBe(false);
    expect(bubble.querySelector('img')).toBeNull();
    expect(bubble.textContent).toContain('<img');
  });

  it('cannot end a script element with owner text', () => {
    expect(botEmbedScript({ ...INPUT, name: '</script><script>alert(1)' })).not.toContain(
      '</script>'
    );
  });
});
