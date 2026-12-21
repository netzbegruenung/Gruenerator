import {
  SITE_CHATBOT_ACCENTS,
  type SiteChatbotAccent,
  type SiteChatbotLauncherSide,
  type SiteChatbotTheme,
} from '@gruenerator/contracts';

import { SITE_CHAT_BUBBLE_FALLBACK } from '../site/SiteChat.js';

export interface BotEmbedInput {
  name: string;
  greeting: string;
  /** `https://grsites.de/bot/<slug>`: the chat the panel frames. */
  chatUrl: string;
  /** Where the script may run; elsewhere it does nothing (the frame would be refused anyway). */
  origins: readonly string[];
  accent: SiteChatbotAccent | null;
  launcherLabel: string;
  launcherSide: SiteChatbotLauncherSide;
  bubble: boolean;
  theme: SiteChatbotTheme;
  /** `open=1`: the panel is open when the page loads. */
  open: boolean;
}

/** How long the greeting bubble waits; the same as on a Website (`client/siteChat.ts`). */
const BUBBLE_DELAY_MS = 4000;

/**
 * `/bot/<slug>/embed.js`: a floating button and panel on someone else's page, for a Chatbot whose
 * owner lists that page's domain. Plain ES2017 with the settings baked in (no JSON fetch, no inline
 * script on the host page); everything lives in a shadow root so the host's styles stay out.
 */
export function botEmbedScript(input: BotEmbedInput): string {
  const config = {
    name: input.name,
    bubbleText: input.greeting.trim() || SITE_CHAT_BUBBLE_FALLBACK,
    src: `${input.chatUrl}?theme=${input.theme}`,
    origins: input.origins,
    color: SITE_CHATBOT_ACCENTS[input.accent ?? 'gruenerator'].color,
    label: input.launcherLabel.trim() || input.name,
    left: input.launcherSide === 'left',
    bubble: input.bubble,
    open: input.open,
    delay: BUBBLE_DELAY_MS,
  };
  // `<` escaped: the values come from the owner and must not end a script element anywhere.
  const json = JSON.stringify(config).replace(/</g, '\\u003c');
  return `(function () {
  'use strict';
  var c = ${json};
  if (c.origins.indexOf(window.location.origin) === -1) {
    console.warn('[Chatbot] ' + window.location.origin + ' ist für „' + c.name + '“ nicht als Domain eingetragen.');
    return;
  }
  if (document.querySelector('[data-grsites-chatbot]')) return;
  var side = c.left ? 'left' : 'right';
  var host = document.createElement('div');
  host.setAttribute('data-grsites-chatbot', '');
  var root = host.attachShadow({ mode: 'open' });
  var css =
    ':host{all:initial}' +
    '.wrap{position:fixed;bottom:16px;' + side + ':16px;z-index:2147483000;display:flex;flex-direction:column;align-items:' + (c.left ? 'flex-start' : 'flex-end') + ';gap:12px;max-width:calc(100vw - 32px);font:16px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#1a1a1a}' +
    '.open{min-height:44px;padding:0 20px;border:0;border-radius:999px;background:' + c.color + ';color:#fff;font:inherit;font-weight:700;cursor:pointer;box-shadow:0 0 0 2px #fff,0 8px 24px rgba(0,0,0,.2)}' +
    '.open:focus-visible,.x:focus-visible{outline:3px solid ' + c.color + ';outline-offset:3px}' +
    '.panel{display:flex;flex-direction:column;width:26rem;max-width:100%;height:min(40rem,80dvh);background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 8px 32px rgba(0,0,0,.25)}' +
    '.head{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:8px 8px 0 20px}' +
    '.head h2{margin:0;font-size:20px}' +
    '.x{min-width:44px;min-height:44px;border:0;border-radius:999px;background:transparent;color:inherit;font-size:24px;cursor:pointer}' +
    '.frame{flex:1;min-height:0;border:0;width:100%}' +
    '.bubble{display:flex;align-items:flex-start;gap:4px;max-width:18rem;padding:8px 4px 8px 16px;background:#fff;border-radius:16px;box-shadow:0 8px 24px rgba(0,0,0,.2)}' +
    '.bubble p{margin:0;padding:8px 0}' +
    '[hidden]{display:none!important}' +
    '@media (max-width:639px){.panel{position:fixed;inset:0;width:100%;height:100dvh;border-radius:0;padding-bottom:env(safe-area-inset-bottom)}.open[aria-expanded="true"]{display:none}}' +
    '@media (prefers-reduced-motion:no-preference){.bubble{animation:in .2s ease-out}@keyframes in{from{opacity:0;transform:translateY(8px)}}}';
  root.innerHTML =
    '<style>' + css + '</style>' +
    '<aside class="wrap" aria-label="Chatbot">' +
    '<div class="panel" role="dialog" hidden><div class="head"><h2></h2>' +
    '<button type="button" class="x" data-close aria-label="Chat schließen">×</button></div></div>' +
    (c.bubble ? '<div class="bubble" hidden><p></p><button type="button" class="x" data-bubble-close aria-label="Hinweis schließen">×</button></div>' : '') +
    '<button type="button" class="open" aria-expanded="false"></button></aside>';
  var panel = root.querySelector('.panel');
  var openButton = root.querySelector('.open');
  var bubble = root.querySelector('.bubble');
  panel.setAttribute('aria-label', c.name);
  root.querySelector('h2').textContent = c.name;
  openButton.textContent = c.label;
  if (bubble) bubble.querySelector('p').textContent = c.bubbleText;
  var frame = null;
  var KEY = 'grsites-chatbot-bubble-dismissed';
  function dismissed() {
    try { return window.sessionStorage.getItem(KEY) === '1'; } catch (e) { return false; }
  }
  function dismiss() {
    if (!bubble) return;
    bubble.hidden = true;
    try { window.sessionStorage.setItem(KEY, '1'); } catch (e) { /* the bubble comes back */ }
  }
  function setOpen(next, focus) {
    if (next && !frame) {
      frame = document.createElement('iframe');
      frame.className = 'frame';
      frame.title = c.name;
      frame.src = c.src;
      panel.appendChild(frame);
    }
    if (next) dismiss();
    panel.hidden = !next;
    openButton.setAttribute('aria-expanded', String(next));
    if (!focus) return;
    if (next) frame.focus();
    else openButton.focus();
  }
  openButton.addEventListener('click', function () { setOpen(panel.hidden, true); });
  root.querySelector('[data-close]').addEventListener('click', function () { setOpen(false, true); });
  root.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && !panel.hidden) {
      event.preventDefault();
      setOpen(false, true);
    }
  });
  if (bubble) {
    bubble.querySelector('[data-bubble-close]').addEventListener('click', dismiss);
    if (!dismissed()) {
      window.setTimeout(function () {
        if (panel.hidden && !dismissed()) bubble.hidden = false;
      }, c.delay);
    }
  }
  (document.body || document.documentElement).appendChild(host);
  if (c.open) setOpen(true, false);
})();
`;
}
