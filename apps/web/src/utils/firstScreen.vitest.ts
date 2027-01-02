import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const afterComposerShell = vi.fn(() => Promise.resolve());
vi.mock('@gruenerator/chat', () => ({ afterComposerShell }));
const homePath = vi.fn(() => '/start');
vi.mock('./startpage', () => ({
  homePath,
  isWorkplaceSurface: (path: string) => path === '/start' || path.startsWith('/start/'),
}));

const load = async (pathname: string) => {
  vi.stubGlobal('window', { location: { pathname } });
  await import('./firstScreen');
};

beforeEach(() => {
  vi.resetModules();
  afterComposerShell.mockClear();
});
afterEach(() => vi.unstubAllGlobals());

it.each(['/start', '/start/chat', '/'])('waits for the composer shell on %s', async (path) => {
  await load(path);
  expect(afterComposerShell).toHaveBeenCalledOnce();
});

it.each(['/chat', '/startseite'])('does not wait on %s', async (path) => {
  await load(path);
  expect(afterComposerShell).not.toHaveBeenCalled();
});

it('does not wait on / where it leads somewhere else', async () => {
  homePath.mockReturnValueOnce('/chat');
  await load('/');
  expect(afterComposerShell).not.toHaveBeenCalled();
});
