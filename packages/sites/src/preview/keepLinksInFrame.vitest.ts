// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

import { keepLinksInFrame } from './keepLinksInFrame';

function setup() {
  document.body.innerHTML =
    '<a id="in" href="#inhalt"><span id="label">Inhalt</span></a>' +
    '<a id="out" href="/anna/impressum">Impressum</a><p id="plain">x</p><section id="inhalt"></section>';
  const target = document.getElementById('inhalt') as HTMLElement;
  target.scrollIntoView = vi.fn();
  return target;
}

describe('keepLinksInFrame', () => {
  it('scrolls to an in-page anchor without navigating', () => {
    const target = setup();
    const event = new MouseEvent('click', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'target', { value: document.getElementById('label') });
    keepLinksInFrame(document, event);
    expect(event.defaultPrevented).toBe(true);
    expect(target.scrollIntoView).toHaveBeenCalled();
  });

  it('blocks other links without scrolling', () => {
    const target = setup();
    const event = new MouseEvent('click', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'target', { value: document.getElementById('out') });
    keepLinksInFrame(document, event);
    expect(event.defaultPrevented).toBe(true);
    expect(target.scrollIntoView).not.toHaveBeenCalled();
  });

  it('follows no link from inside a field edited in place, and does not navigate', () => {
    const target = setup();
    const label = document.getElementById('label') as HTMLElement;
    label.setAttribute('data-inline-edit', '');
    const event = new MouseEvent('click', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'target', { value: label });
    keepLinksInFrame(document, event);
    expect(event.defaultPrevented).toBe(true);
    expect(target.scrollIntoView).not.toHaveBeenCalled();
  });

  it('leaves clicks outside links alone', () => {
    setup();
    const event = new MouseEvent('click', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'target', { value: document.getElementById('plain') });
    keepLinksInFrame(document, event);
    expect(event.defaultPrevented).toBe(false);
  });

  it('hands a link to another page of the site over instead of navigating', () => {
    document.body.innerHTML =
      '<a id="page" href="/anna/ueber-mich" data-site-page="p2"><span id="inner">Über mich</span></a>';
    const onPageLink = vi.fn();
    const event = new MouseEvent('click', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'target', { value: document.getElementById('inner') });
    keepLinksInFrame(document, event, onPageLink);
    expect(event.defaultPrevented).toBe(true);
    expect(onPageLink).toHaveBeenCalledWith('p2');
  });

  it('keeps the page still on a header menu link while editing, and scrolls in the preview', () => {
    document.body.innerHTML =
      '<header><nav><a id="nav" href="#themes">Themen</a></nav></header><section id="themes"></section>';
    const target = document.getElementById('themes') as HTMLElement;
    target.scrollIntoView = vi.fn();
    const click = () => {
      const event = new MouseEvent('click', { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'target', { value: document.getElementById('nav') });
      return event;
    };
    const editing = click();
    keepLinksInFrame(document, editing, undefined, true);
    expect(editing.defaultPrevented).toBe(true);
    expect(target.scrollIntoView).not.toHaveBeenCalled();
    keepLinksInFrame(document, click());
    expect(target.scrollIntoView).toHaveBeenCalledOnce();
  });

  it('turns a card by setting the hash, so `:target` matches inside the frame', () => {
    document.body.innerHTML =
      '<a id="flip" href="#qr" data-site-flip>QR-Code</a><section id="qr"></section>';
    const target = document.getElementById('qr') as HTMLElement;
    target.scrollIntoView = vi.fn();
    const event = new MouseEvent('click', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'target', { value: document.getElementById('flip') });
    keepLinksInFrame(document, event, undefined, true);
    expect(event.defaultPrevented).toBe(true);
    expect(document.location.hash).toBe('#qr');
    expect(target.scrollIntoView).not.toHaveBeenCalled();
  });
});
