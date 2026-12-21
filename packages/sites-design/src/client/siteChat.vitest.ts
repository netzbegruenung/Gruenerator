// @vitest-environment jsdom
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SiteChatLauncher, type SiteChatView } from '../site/SiteChat.js';

import { initSiteChat, parseFrame, visibleAnswer } from './siteChat.js';

const BOT: SiteChatView = {
  name: 'Frag Anna',
  greeting: 'Hallo!',
  suggestions: ['Radwege?'],
  launcher: true,
};
const LINKS = { chat: '/anna/chat', datenschutz: '/anna/datenschutz' };

const frame = (event: string, data: unknown) =>
  `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

function streamOf(...chunks: string[]): Response {
  const bytes = new TextEncoder();
  return new Response(
    new ReadableStream({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(bytes.encode(chunk));
        controller.close();
      },
    }),
    { status: 200, headers: { 'Content-Type': 'text/event-stream' } }
  );
}

const fetchFn = vi.fn<typeof fetch>();
const $ = <T extends Element = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)!;

async function settle() {
  for (let i = 0; i < 20; i += 1) await new Promise((resolve) => setTimeout(resolve, 0));
}

beforeEach(() => {
  document.body.innerHTML = renderToStaticMarkup(
    createElement(SiteChatLauncher, { chat: { ...BOT, token: 'tok.123' }, links: LINKS })
  );
  document.documentElement.removeAttribute('data-site-chat-ready');
  fetchFn.mockReset();
  initSiteChat(document, fetchFn);
});

describe('parseFrame and visibleAnswer', () => {
  it('reads one event frame and ignores broken ones', () => {
    expect(parseFrame('event: text_delta\ndata: {"text":"a"}')).toEqual({
      event: 'text_delta',
      data: { text: 'a' },
    });
    expect(parseFrame('event: x\ndata: {nope')).toBeNull();
    expect(parseFrame(': ping')).toBeNull();
  });

  it('turns citation markers into numbers', () =>
    expect(visibleAnswer('Ja[cite:1], sicher[cite:2].')).toBe('Ja[1], sicher[2].'));
});

describe('initSiteChat', () => {
  it('opens and closes the panel from the button, Escape returns focus', () => {
    const open = $<HTMLAnchorElement>('[data-chat-open]');
    const panel = $('[data-chat-panel]');
    expect(open.getAttribute('aria-expanded')).toBe('false');
    open.click();
    expect(panel.hidden).toBe(false);
    expect(open.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe($('textarea'));
    $('textarea').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(panel.hidden).toBe(true);
    expect(document.activeElement).toBe(open);
  });

  it('streams the answer as text and lists the sources', async () => {
    fetchFn.mockResolvedValue(
      streamOf(
        frame('text_delta', { text: 'Mehr Radwege' }),
        frame('text_delta', { text: '[cite:1]. <b>x</b>' }),
        frame('completion', {
          answer: 'Mehr Radwege[cite:1]. <b>x</b>',
          citations: [
            { index: '1', title: 'Programm', quote: 'Wir bauen Radwege.', url: 'https://a.de/p' },
          ],
        })
      )
    );
    $<HTMLButtonElement>('[data-chat-suggestion]').click();
    await settle();

    const [url, init] = fetchFn.mock.calls[0]!;
    expect(url).toBe('/anna/chat');
    expect(init?.body).toBe(JSON.stringify({ question: 'Radwege?', token: 'tok.123' }));
    expect(init?.credentials).toBe('omit');
    const bot = document.querySelectorAll('[data-chat-from="bot"]');
    const answer = bot[bot.length - 1]!;
    expect(answer.querySelector('p')?.textContent).toBe('Mehr Radwege[1]. <b>x</b>');
    expect(answer.querySelector('b')).toBeNull();
    const link = answer.querySelector('a')!;
    expect(link.getAttribute('href')).toBe('https://a.de/p');
    expect(link.textContent).toBe('Programm');
    expect(answer.querySelector('ol li span')?.textContent).toBe('1');
    expect($('[data-chat-welcome]').hasAttribute('hidden')).toBe(true);
    expect(answer.querySelector('[data-chat-typing]')).toBeNull();
    expect($('[data-chat-status]').textContent).toBe('');
  });

  it('shows the refusal the server names', async () => {
    fetchFn.mockResolvedValue(
      new Response(JSON.stringify({ error: 'Morgen geht es weiter.' }), { status: 429 })
    );
    $<HTMLTextAreaElement>('textarea').value = 'Noch eine?';
    $<HTMLFormElement>('[data-chat-form]').requestSubmit();
    await settle();
    expect($('[data-chat-notice]').textContent).toBe('Morgen geht es weiter.');
    expect($('[data-chat-notice]').hasAttribute('hidden')).toBe(false);
    expect(document.querySelector('[data-chat-from="bot"]')).toBeNull();
  });

  it('shows a one-delta or completion-only answer', async () => {
    fetchFn.mockResolvedValueOnce(
      streamOf(
        frame('text_delta', { text: 'Ganz auf einmal.' }),
        frame('completion', { answer: 'Ganz auf einmal.', citations: [] })
      )
    );
    $<HTMLButtonElement>('[data-chat-suggestion]').click();
    await settle();
    let bot = document.querySelectorAll('[data-chat-from="bot"]');
    expect(bot[bot.length - 1]!.querySelector('p')?.textContent).toBe('Ganz auf einmal.');

    fetchFn.mockResolvedValueOnce(
      streamOf(frame('completion', { answer: 'Nur Abschluss.', citations: [] }))
    );
    $<HTMLTextAreaElement>('textarea').value = 'Noch?';
    $<HTMLFormElement>('[data-chat-form]').requestSubmit();
    await settle();
    bot = document.querySelectorAll('[data-chat-from="bot"]');
    expect(bot[bot.length - 1]!.querySelector('p')?.textContent).toBe('Nur Abschluss.');
  });

  it('tells the visitor to reload when the token ran out', async () => {
    fetchFn.mockResolvedValue(new Response('{}', { status: 403 }));
    $<HTMLTextAreaElement>('textarea').value = 'Hallo?';
    $<HTMLFormElement>('[data-chat-form]').requestSubmit();
    await settle();
    expect($('[data-chat-notice]').textContent).toContain('Lade sie neu');
  });

  it('sends nothing for an empty question', async () => {
    $<HTMLFormElement>('[data-chat-form]').requestSubmit();
    await settle();
    expect(fetchFn).not.toHaveBeenCalled();
  });
});
