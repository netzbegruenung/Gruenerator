// @vitest-environment jsdom
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SiteChatLauncher, type SiteChatView } from '../site/SiteChat.js';

import { BUBBLE_DELAY_MS, initSiteChat } from './siteChat.js';

const BOT: SiteChatView = {
  name: 'Frag Anna',
  greeting: 'Hallo!',
  suggestions: ['Radwege?'],
  launcher: true,
};
const LINKS = { chat: '/anna/chat', datenschutz: '/anna/datenschutz' };

const $ = <T extends Element = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)!;

beforeEach(() => {
  document.body.innerHTML = renderToStaticMarkup(
    createElement(SiteChatLauncher, { chat: BOT, links: LINKS })
  );
  document.documentElement.removeAttribute('data-site-chat-ready');
  initSiteChat(document);
});

describe('site chat launcher', () => {
  it('loads the chat frame only when the panel first opens', () => {
    const frame = $<HTMLIFrameElement>('[data-chat-panel] iframe');
    expect(frame.getAttribute('src')).toBeNull();
    $<HTMLAnchorElement>('[data-chat-open]').click();
    expect(frame.getAttribute('src')).toBe('/anna/chat?embed=1');
  });

  it('opens and closes the panel from the button, Escape returns focus', () => {
    const open = $<HTMLAnchorElement>('[data-chat-open]');
    const panel = $('[data-chat-panel]');
    expect(open.getAttribute('aria-expanded')).toBe('false');
    open.click();
    expect(panel.hidden).toBe(false);
    expect(open.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe($('[data-chat-panel] iframe'));
    panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(panel.hidden).toBe(true);
    expect(document.activeElement).toBe(open);
  });

  it('closes from the close button', () => {
    $<HTMLAnchorElement>('[data-chat-open]').click();
    $<HTMLButtonElement>('[data-chat-close]').click();
    expect($('[data-chat-panel]').hidden).toBe(true);
  });

  it('without script the button links the chat page', () => {
    expect($<HTMLAnchorElement>('[data-chat-open]').getAttribute('href')).toBe('/anna/chat');
  });
});

describe('block „Chat“', () => {
  const withTrigger = (launcher: boolean) => {
    document.body.innerHTML =
      '<a href="/anna/chat" data-chat-trigger>Frage stellen</a>' +
      (launcher
        ? renderToStaticMarkup(createElement(SiteChatLauncher, { chat: BOT, links: LINKS }))
        : '');
    document.documentElement.removeAttribute('data-site-chat-ready');
    initSiteChat(document);
  };

  it('opens the panel instead of following the link', () => {
    withTrigger(true);
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    $<HTMLAnchorElement>('[data-chat-trigger]').dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    expect($('[data-chat-panel]').hidden).toBe(false);
  });

  it('keeps the link to the chat page without a launcher', () => {
    withTrigger(false);
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    $<HTMLAnchorElement>('[data-chat-trigger]').dispatchEvent(click);
    expect(click.defaultPrevented).toBe(false);
  });
});

describe('greeting bubble', () => {
  const withBubble = () => {
    document.body.innerHTML = renderToStaticMarkup(
      createElement(SiteChatLauncher, { chat: { ...BOT, bubble: true }, links: LINKS })
    );
    document.documentElement.removeAttribute('data-site-chat-ready');
    initSiteChat(document);
  };

  beforeEach(() => {
    vi.useFakeTimers();
    sessionStorage.clear();
  });
  afterEach(() => vi.useRealTimers());

  it('appears after a few seconds with the greeting', () => {
    withBubble();
    expect($('[data-chat-bubble]').hidden).toBe(true);
    vi.advanceTimersByTime(BUBBLE_DELAY_MS);
    expect($('[data-chat-bubble]').hidden).toBe(false);
    expect($('[data-chat-bubble]').textContent).toContain('Hallo!');
  });

  it('stays away for the visit once closed', () => {
    withBubble();
    vi.advanceTimersByTime(BUBBLE_DELAY_MS);
    $<HTMLButtonElement>('[data-chat-bubble-close]').click();
    expect($('[data-chat-bubble]').hidden).toBe(true);
    withBubble();
    vi.advanceTimersByTime(BUBBLE_DELAY_MS);
    expect($('[data-chat-bubble]').hidden).toBe(true);
  });

  it('never shows once the panel was opened', () => {
    withBubble();
    $<HTMLAnchorElement>('[data-chat-open]').click();
    vi.advanceTimersByTime(BUBBLE_DELAY_MS);
    expect($('[data-chat-bubble]').hidden).toBe(true);
  });
});

describe('launcher look', () => {
  it('carries its own label and sits on the left when asked', () => {
    document.body.innerHTML = renderToStaticMarkup(
      createElement(SiteChatLauncher, {
        chat: { ...BOT, launcherLabel: 'Frag mich', launcherSide: 'left' },
        links: LINKS,
      })
    );
    expect($('[data-chat-open]').textContent).toBe('Frag mich');
    expect($('[data-site-chat-launcher]').className).toContain('site:start-4');
  });
});
