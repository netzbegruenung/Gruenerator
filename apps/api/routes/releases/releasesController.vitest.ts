import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../utils/redis/jsonCache.js', () => ({
  getCachedJson: vi.fn(async () => null),
  setCachedJson: vi.fn(async () => undefined),
}));

import { buildUpdaterConfig, latestBeta, latestStable } from './releasesController.js';

const url = (name: string) => `https://github.example/download/${name}`;

// Asset names as the release workflow uploads them (desktop-v1.2.0 and, for the
// ARM builds, desktop-v1.3.0-beta.5).
const INSTALLERS = [
  'Gruenerator-1.3.0-1.aarch64.rpm',
  'Gruenerator-1.3.0-1.x86_64.rpm',
  'Gruenerator_1.3.0_aarch64.AppImage',
  'Gruenerator_1.3.0_amd64.AppImage',
  'Gruenerator_1.3.0_amd64.deb',
  'Gruenerator_1.3.0_arm64.deb',
  'Gruenerator_1.3.0_x64-setup.exe',
  'Gruenerator_1.3.0_x64_en-US.msi',
  'Gruenerator_aarch64.app.tar.gz',
  'Gruenerator_x64.app.tar.gz',
];

const release = (names: string[]) => ({
  tag_name: 'desktop-v1.3.0',
  name: null,
  body: null,
  published_at: '2026-12-23T00:00:00Z',
  draft: false,
  prerelease: false,
  assets: names.map((name, id) => ({ id, name, browser_download_url: url(name), size: 1 })),
});

const signed = (names: string[]) => names.flatMap((name) => [`${name}.sig`, name]);

const fetchMock = vi.fn(async (input: string) => new Response(`signature of ${input}\n`));

beforeEach(() => {
  fetchMock.mockClear();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe('latestStable and latestBeta', () => {
  it('see published desktop releases only', () => {
    const tagged = (tag_name: string, extra = {}) => ({ ...release([]), tag_name, ...extra });
    const releases = [
      tagged('v9.0.0'),
      tagged('mobile-v2.0.0', { prerelease: true }),
      tagged('desktop-v1.5.0', { draft: true }),
      tagged('desktop-v1.4.0-beta.1', { prerelease: true }),
      tagged('desktop-v1.3.0'),
    ];

    expect(latestStable(releases)?.tag_name).toBe('desktop-v1.3.0');
    expect(latestBeta(releases)?.tag_name).toBe('desktop-v1.4.0-beta.1');
    expect(latestStable(releases.slice(0, 2))).toBeNull();
  });
});

describe('buildUpdaterConfig', () => {
  it('gives every installer kind its own artifact', async () => {
    const config = await buildUpdaterConfig(
      release([
        'Gruenerator_1.3.0_aarch64.dmg',
        'Gruenerator_1.3.0_x64.dmg',
        'latest.json',
        ...signed(INSTALLERS),
      ])
    );

    const files = Object.fromEntries(
      Object.entries(config!.platforms).map(([key, p]) => [key, p.url.split('/').pop()])
    );
    expect(files).toEqual({
      'darwin-aarch64': 'Gruenerator_aarch64.app.tar.gz',
      'darwin-x86_64': 'Gruenerator_x64.app.tar.gz',
      'linux-x86_64': 'Gruenerator_1.3.0_amd64.AppImage',
      'linux-x86_64-appimage': 'Gruenerator_1.3.0_amd64.AppImage',
      'linux-x86_64-deb': 'Gruenerator_1.3.0_amd64.deb',
      'linux-x86_64-rpm': 'Gruenerator-1.3.0-1.x86_64.rpm',
      'linux-aarch64': 'Gruenerator_1.3.0_aarch64.AppImage',
      'linux-aarch64-appimage': 'Gruenerator_1.3.0_aarch64.AppImage',
      'linux-aarch64-deb': 'Gruenerator_1.3.0_arm64.deb',
      'linux-aarch64-rpm': 'Gruenerator-1.3.0-1.aarch64.rpm',
      'windows-x86_64': 'Gruenerator_1.3.0_x64-setup.exe',
      'windows-x86_64-nsis': 'Gruenerator_1.3.0_x64-setup.exe',
      'windows-x86_64-msi': 'Gruenerator_1.3.0_x64_en-US.msi',
    });
    for (const platform of Object.values(config!.platforms)) {
      expect(platform.signature).toBe(`signature of ${platform.url}.sig`);
    }
    expect(config!.version).toBe('1.3.0');
  });

  it('omits artifacts without a signature file', async () => {
    const config = await buildUpdaterConfig(
      release(['Gruenerator_1.3.0_x64-setup.exe', ...signed(['Gruenerator_1.3.0_amd64.deb'])])
    );
    expect(Object.keys(config!.platforms)).toEqual(['linux-x86_64-deb']);
  });

  it('returns null when a release has nothing to update from', async () => {
    expect(await buildUpdaterConfig(release(['Gruenerator_1.3.0_x64.dmg']))).toBeNull();
  });

  it('fails rather than letting an msi install fall back to the nsis installer', async () => {
    fetchMock.mockImplementation(async (input: string) =>
      input.endsWith('.msi.sig') ? new Response('nope', { status: 502 }) : new Response('signature')
    );
    await expect(buildUpdaterConfig(release(signed(INSTALLERS)))).rejects.toThrow('502');
  });
});
