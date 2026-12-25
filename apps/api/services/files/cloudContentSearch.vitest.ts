import { describe, expect, it, vi } from 'vitest';

import {
  CONTENT_SEARCH_MAX_FILES,
  matchText,
  parseSearchTerms,
  searchCloudContents,
} from './cloudContentSearch.js';

import type { CloudEntry, CloudFileProvider, CloudRoot } from './types.js';

const ROOT: CloudRoot = {
  connectionId: 'link-1',
  providerId: 'nextcloud-share',
  label: 'Ablage',
  host: 'cloud.example.org',
  origin: 'own',
  isActive: true,
  writable: false,
  secret: 'https://cloud.example.org/s/AbCdEf',
};

function file(path: string, over: Partial<CloudEntry> = {}): CloudEntry {
  return {
    path,
    name: path.split('/').pop() ?? path,
    isDirectory: false,
    size: 1000,
    mimeType: null,
    lastModified: new Date('2026-01-01'),
    etag: null,
    isSupported: true,
    ...over,
  };
}

function providerWith(files: Record<string, string>, entries?: CloudEntry[]) {
  const read = vi.fn(async (_root: CloudRoot, path: string) => {
    const text = files[path];
    if (text === undefined) throw new Error('weg');
    return { buffer: Buffer.from(text), mimeType: 'text/plain', size: text.length };
  });
  const list = vi.fn(async () => ({
    entries: entries ?? Object.keys(files).map((p) => file(p)),
    folderCount: 0,
    depthLimited: false,
    truncated: false,
  }));
  return { provider: { list, read } as unknown as CloudFileProvider, list, read };
}

describe('parseSearchTerms', () => {
  it('splits words, keeps quoted phrases, lowercases and drops one-letter noise', () => {
    expect(parseSearchTerms('Windkraft "grüne Welle" a  „Haushalt 2027“')).toEqual([
      'windkraft',
      'grüne welle',
      'haushalt 2027',
    ]);
  });
});

describe('matchText', () => {
  it('needs every term (AND) and counts all occurrences', () => {
    const text = 'Der Radweg kommt. Später noch einmal: Radweg und Haushalt.';
    expect(matchText(text, ['radweg', 'haushalt'])?.occurrences).toBe(3);
    expect(matchText(text, ['radweg', 'tram'])).toBeNull();
  });

  it('cuts short snippets around the hits', () => {
    const text = `${'x '.repeat(200)}Beschluss zur Kita ${'y '.repeat(200)}`;
    const match = matchText(text, ['kita']);
    expect(match?.snippets).toHaveLength(1);
    expect(match?.snippets[0]).toMatch(/^….*Kita.*…$/);
    expect(match!.snippets[0]!.length).toBeLessThan(260);
  });
});

describe('searchCloudContents', () => {
  it('finds files by content in subfolders and ranks by occurrences', async () => {
    const { provider, list } = providerWith({
      'A/B/C/D/tief.md': 'Windkraft Windkraft Windkraft',
      'A/flach.txt': 'einmal Windkraft',
      'A/anders.txt': 'Solar',
    });
    const result = await searchCloudContents({
      provider,
      root: ROOT,
      path: 'A',
      query: 'windkraft',
    });
    expect(list).toHaveBeenCalledWith(ROOT, 'A', { recursive: true });
    expect(result.hits.map((h) => h.path)).toEqual(['A/B/C/D/tief.md', 'A/flach.txt']);
    expect(result.searched).toBe(3);
  });

  it('lists scans and images as not searched instead of silently missing them', async () => {
    const { provider, read } = providerWith({}, [file('Scan.png'), file('Film.mp4')]);
    const result = await searchCloudContents({ provider, root: ROOT, path: '', query: 'kita' });
    expect(read).not.toHaveBeenCalled();
    expect(result.skipped.needsOcr).toEqual(['Scan.png']);
    expect(result.skipped.unsupported).toBe(1);
  });

  it('downloads at most the newest files up to the cap and counts the rest', async () => {
    const entries = Array.from({ length: CONTENT_SEARCH_MAX_FILES + 5 }, (_, i) =>
      file(`f${i}.txt`, { lastModified: new Date(2026, 0, 1 + i) })
    );
    const files = Object.fromEntries(entries.map((e) => [e.path, 'Inhalt']));
    const { provider, read } = providerWith(files, entries);
    const result = await searchCloudContents({ provider, root: ROOT, path: '', query: 'inhalt' });
    expect(read).toHaveBeenCalledTimes(CONTENT_SEARCH_MAX_FILES);
    expect(result.skipped.overLimit).toBe(5);
    // Die ältesten fallen weg, nicht die neuesten.
    expect(read.mock.calls.map((c) => c[1])).not.toContain('f0.txt');
  });

  it('reports a failed download as unreadable and keeps going', async () => {
    const { provider } = providerWith({ 'ok.txt': 'Kita' }, [file('ok.txt'), file('weg.txt')]);
    const result = await searchCloudContents({ provider, root: ROOT, path: '', query: 'kita' });
    expect(result.hits.map((h) => h.path)).toEqual(['ok.txt']);
    expect(result.skipped.unreadable).toEqual(['weg.txt']);
  });

  it('still names a file whose name matches although its content cannot be searched', async () => {
    const { provider } = providerWith({}, [file('Kita-Plakat.png')]);
    const result = await searchCloudContents({ provider, root: ROOT, path: '', query: 'kita' });
    expect(result.hits).toEqual([
      {
        path: 'Kita-Plakat.png',
        name: 'Kita-Plakat.png',
        occurrences: 0,
        nameMatch: true,
        snippets: [],
      },
    ]);
  });
});
