/**
 * index.html shows the top of `/` and `/login` before the bundle arrives. Its
 * markup and its choice between the variants are written by hand there, so this
 * runs the real inline script and compares the result with what React renders.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import LoginPage from '../../features/auth/pages/LoginPage';
import { renderWithProviders, screen } from '../../test-utils';
import StartpageHero from '../pages/Startseite/StartpageHero';

import HeroSplash from './HeroSplash';

vi.mock('../../hooks/useAuth', () => ({
  authStatusQueryOptions: { queryKey: ['authStatus'], queryFn: () => new Promise(() => {}) },
  useInstantAuth: () => ({ setLoginIntent: vi.fn() }),
}));

const indexHtml = new DOMParser().parseFromString(
  readFileSync(path.resolve(import.meta.dirname, '../../../index.html'), 'utf8'),
  'text/html'
);
const script = [...indexHtml.querySelectorAll('script')].find((s) =>
  s.textContent.includes('__gruenHeroShell')
)!.textContent;

async function open(url: string, session?: unknown) {
  window.history.replaceState(null, '', url);
  document.body.innerHTML = [...indexHtml.querySelectorAll('template, #root')]
    .map((el) => el.outerHTML)
    .join('');
  if (session !== undefined) {
    window.__gruenAuthStatus = {
      url: '',
      startedAt: 0,
      promise: Promise.resolve(Response.json(session)),
    };
  }
  // eslint-disable-next-line @typescript-eslint/no-unsafe-call -- the page's own inline script
  new Function(script)();
  await new Promise((resolve) => setTimeout(resolve, 20));
  return document.querySelector('#root > .hero-shell');
}

function inCountry(timeZone: string, language = 'de-DE') {
  vi.spyOn(Intl, 'DateTimeFormat').mockReturnValue({
    resolvedOptions: () => ({ timeZone }),
  } as unknown as Intl.DateTimeFormat);
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue([language]);
}

/** What is visible: tags, classes, drawing and text, without semantics and behaviour. */
function visible(container: Element): string {
  const copy = container.cloneNode(true) as Element;
  copy.querySelectorAll('.sr-only').forEach((el) => el.remove());
  copy
    .querySelectorAll('.sp-collapse:not(.sp-collapse-open) ul')
    .forEach((el) => el.replaceChildren());
  for (const el of copy.querySelectorAll('*')) {
    const attributes = [...el.attributes].sort((a, b) => a.name.localeCompare(b.name));
    for (const { name, value } of attributes) {
      el.removeAttribute(name);
      // Put back in one order, so that the order in the source does not matter.
      if (!/^(aria-|data-|role$|inert$|id$|href$|disabled$|type$)/.test(name))
        el.setAttribute(name, value);
    }
  }
  // Spaces between words count; those at the edge of a paragraph or button never show.
  return copy.innerHTML
    .replace(/\s+/g, ' ')
    .replace(/> </g, '><')
    .replace(/(<(?:p|button)\b[^>]*>) /g, '$1')
    .replace(/ (<\/(?:p|button)>)/g, '$1');
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  delete window.__gruenAuthStatus;
  delete window.__gruenHeroShell;
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

const COUNTRIES = [
  ['Germany', 'Europe/Berlin', 'de-DE', null],
  ['Austria', 'Europe/Vienna', 'de-DE', null],
  ['de-AT abroad', 'Asia/Tokyo', 'de-AT', null],
  ['unknown country', 'UTC', 'de-DE', null],
  ['remembered provider', 'UTC', 'de-DE', 'gruene-oesterreich'],
] as const;

describe.each(COUNTRIES)('hero shell, %s', (_name, zone, language, remembered) => {
  beforeEach(() => {
    inCountry(zone, language);
    if (remembered) localStorage.setItem('gruenerator.loginProvider', remembered);
  });

  it('matches the start page', async () => {
    const shell = visible((await open('/', null))!);
    document.body.innerHTML = '';
    const { container } = renderWithProviders(<StartpageHero onScrollToContent={() => {}} />);
    expect(shell).toBe(visible(container));
  });

  it('matches the login page', async () => {
    const shell = visible((await open('/login?redirectTo=%2Fchat'))!);
    document.body.innerHTML = '';
    const { container } = renderWithProviders(<LoginPage />, { route: '/login' });
    expect(shell).toBe(visible(container));
  });
});

describe('hero shell', () => {
  beforeEach(() => inCountry('Europe/Berlin'));

  it('is hidden from assistive technology and not operable', async () => {
    const shell = (await open('/login')) as HTMLElement;
    expect(shell).toHaveAttribute('aria-hidden', 'true');
    expect(shell.inert).toBe(true);
  });

  it('never shows the landing page to a member or without a session answer', async () => {
    expect(await open('/', { user: { id: 'x' } })).toBeNull();
    delete window.__gruenAuthStatus;
    expect(await open('/')).toBeNull();
  });

  it.each([
    '/start',
    '/datenschutz',
    '/login?login=gruenerator',
    '/login?embedded=1',
    '/login?redirectTo=gruenerator%3A%2F%2Fauth',
  ])('leaves the app shell alone on %s', async (url) => {
    expect(await open(url, null)).toBeNull();
  });

  it('leaves the app shell alone after an expired session and in the desktop app', async () => {
    sessionStorage.setItem('gruenerator_session_expired', '1');
    expect(await open('/login')).toBeNull();
    sessionStorage.clear();
    vi.stubGlobal('__TAURI__', {});
    expect(await open('/login')).toBeNull();
  });

  it('stays out of the way once React has rendered', async () => {
    let answer: (r: Response) => void = () => {};
    const promise = new Promise<Response>((resolve) => (answer = resolve));
    window.__gruenAuthStatus = { url: '', startedAt: 0, promise };
    await open('/');
    document.getElementById('root')!.innerHTML = '<main></main>';
    answer(Response.json(null));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(document.querySelector('.hero-shell')).toBeNull();
  });

  it('is kept by HeroSplash on its own path only', async () => {
    const html = (await open('/login'))!.innerHTML;
    document.body.innerHTML = '';
    const { container, unmount } = renderWithProviders(<HeroSplash fallback={<p>Skelett</p>} />);
    expect(container.querySelector('.hero-shell')!.innerHTML).toBe(html);
    expect(screen.getByRole('status')).toHaveTextContent('Wird geladen');
    unmount();
    window.history.replaceState(null, '', '/datenschutz');
    renderWithProviders(<HeroSplash fallback={<p>Skelett</p>} />);
    expect(screen.getByText('Skelett')).toBeInTheDocument();
  });

  // A different file for the same face would be downloaded on top of the app's.
  it('uses the font files of the app stylesheet', () => {
    const files = (text: string) => [...text.matchAll(/fonts\/([\w-]+\.woff2)/g)].map((m) => m[1]);
    const stylesheet = readFileSync(
      path.resolve(import.meta.dirname, '../../assets/styles/common/typography.css'),
      'utf8'
    );
    const shell = files(indexHtml.body.innerHTML);
    expect(shell.length).toBeGreaterThan(0);
    expect(files(stylesheet)).toEqual(expect.arrayContaining(shell));
  });
});
