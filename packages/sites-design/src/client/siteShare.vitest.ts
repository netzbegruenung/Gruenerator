// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { initSiteShare } from './siteShare.js';

const URL_ = 'https://grsites.de/anna';

const button = (n = 0) => document.querySelectorAll<HTMLButtonElement>('[data-site-share]')[n]!;
const status = (n = 0) => document.querySelectorAll('[data-site-share-status]')[n]!.textContent;
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const markup = `<div><button type="button" hidden data-site-share data-share-url="${URL_}"
  data-share-title="Anna Beispiel">Teilen</button><span role="status" data-site-share-status></span></div>`;

beforeEach(() => {
  document.documentElement.removeAttribute('data-site-share-ready');
  document.body.innerHTML = markup + markup;
});

describe('initSiteShare', () => {
  it('shows the buttons and shares title and address', async () => {
    const share = vi.fn(async () => {});
    expect(button().hidden).toBe(true);
    initSiteShare(document, { share } as never);
    expect(button().hidden).toBe(false);
    expect(button(1).hidden).toBe(false);
    button(1).click();
    await settle();
    expect(share).toHaveBeenCalledWith({ title: 'Anna Beispiel', url: URL_ });
    expect(status(1)).toBe('');
  });

  it('copies without a share dialog and says so beside the button', async () => {
    const writeText = vi.fn(async () => {});
    initSiteShare(document, { clipboard: { writeText } } as never);
    button(1).click();
    await settle();
    expect(writeText).toHaveBeenCalledWith(URL_);
    expect(status(1)).toBe('Link kopiert');
    expect(status(0)).toBe('');
  });

  it('says nothing when the person closes the share dialog', async () => {
    const writeText = vi.fn(async () => {});
    const share = vi.fn(async () => {
      throw new DOMException('closed', 'AbortError');
    });
    initSiteShare(document, { share, clipboard: { writeText } } as never);
    button().click();
    await settle();
    expect(writeText).not.toHaveBeenCalled();
    expect(status()).toBe('');
  });

  it('copies when sharing fails for another reason', async () => {
    const writeText = vi.fn(async () => {});
    const share = vi.fn(async () => {
      throw new DOMException('no', 'NotAllowedError');
    });
    initSiteShare(document, { share, clipboard: { writeText } } as never);
    button().click();
    await settle();
    expect(status()).toBe('Link kopiert');
  });

  it('reports a refused copy', async () => {
    const writeText = vi.fn(async () => {
      throw new Error('denied');
    });
    initSiteShare(document, { clipboard: { writeText } } as never);
    button().click();
    await settle();
    expect(status()).toBe('Link konnte nicht kopiert werden');
  });

  it('keeps the button hidden where it could do nothing', () => {
    initSiteShare(document, {} as never);
    expect(button().hidden).toBe(true);
  });
});
