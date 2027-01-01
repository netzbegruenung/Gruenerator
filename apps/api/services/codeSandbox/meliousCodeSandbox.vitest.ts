/**
 * The Melious sandbox speaks Markdown, not fields: these tests pin the parser
 * against answers recorded live on 19.12.2026, and the runner against a stubbed
 * fetch (no network in the suite).
 */
import { randomBytes } from 'node:crypto';
import { inflateSync } from 'node:zlib';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const env = vi.hoisted(() => ({ MELIOUS_API_KEY: 'test-key' as string | undefined }));
vi.mock('../../config/env.js', () => ({ env }));

import {
  buildSandboxProgram,
  MAX_PAYLOAD_CODE_CHARS,
  parseSandboxResult,
  runInMeliousSandbox,
  SandboxInputTooLargeError,
} from './meliousCodeSandbox.js';

const SUCCESS = `Code execution successful (3634ms)

Console:
ok

Stderr:
warn

Images:
![__figure_0.png](https://api.melious.ai/v1/code/artifacts/678a)

Files:
- [je person.csv](https://api.melious.ai/v1/code/artifacts/76b3) (984 B, text/csv)`;

const FAILURE = `Code execution error (2924ms)

Console:
vorher

Error:
Traceback (most recent call last):
  File "/tmp/script.py", line 19, in <module>
    x = 1/0
        ~^~
ZeroDivisionError: division by zero`;

describe('parseSandboxResult', () => {
  it('liest Konsole, Stderr und Links aus einem Erfolg', () => {
    expect(parseSandboxResult(SUCCESS)).toEqual({
      succeeded: true,
      console: 'ok',
      stderr: 'warn',
      error: '',
      links: [
        { name: '__figure_0.png', url: 'https://api.melious.ai/v1/code/artifacts/678a' },
        { name: 'je person.csv', url: 'https://api.melious.ai/v1/code/artifacts/76b3' },
      ],
    });
  });

  it('erkennt einen Python-Fehler an der ersten Zeile, die Antwort selbst ist success: true', () => {
    const parsed = parseSandboxResult(FAILURE);
    expect(parsed.succeeded).toBe(false);
    expect(parsed.console).toBe('vorher');
    expect(parsed.error).toContain('ZeroDivisionError: division by zero');
  });
});

describe('buildSandboxProgram', () => {
  it('trägt die Datei komprimiert ein und lädt df mit dem Setup des Browsers', () => {
    const csv = 'Land;Wert\nDE;3\n';
    const program = buildSandboxProgram('print(df)', [
      { name: '../x.csv', mimeType: 'text/csv', data: Buffer.from(csv).toString('base64') },
    ]);
    const inputs = JSON.parse(
      JSON.parse(/__inputs = json\.loads\((".*")\)/.exec(program)?.[1] ?? '""') as string
    ) as Array<{ name: string; blob: string }>;
    expect(inflateSync(Buffer.from(inputs[0]?.blob ?? '', 'base64')).toString()).toBe(csv);
    // Upload names are written through basename, never as a path.
    expect(program).toContain("os.path.basename(__f['name'])");
    expect(program).toContain('_gruen_load_csv');
    expect(program).toContain("shutil.copy(__n, os.path.join('/output', __n))");
  });

  it('ohne Datei kein Setup', () => {
    expect(buildSandboxProgram('print(1)', [])).toContain('__setup_code = ""');
  });
});

describe('runInMeliousSandbox', () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    env.MELIOUS_API_KEY = 'test-key';
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  const executeAnswer = (result: string): Response =>
    new Response(JSON.stringify({ success: true, status: 'success', result, error: null }));

  it('lädt Grafiken und Dateien mit dem Schlüssel und gibt sie als base64 zurück', async () => {
    fetchMock
      .mockResolvedValueOnce(executeAnswer(SUCCESS))
      .mockResolvedValueOnce(new Response(Buffer.from('PNG')))
      .mockResolvedValueOnce(new Response(Buffer.from('a,b')));

    const out = await runInMeliousSandbox('print("ok")', []);

    expect(out).toEqual({
      ok: true,
      stdout: 'ok\nwarn',
      error: null,
      figures: [Buffer.from('PNG').toString('base64')],
      files: [{ name: 'je person.csv', base64: Buffer.from('a,b').toString('base64') }],
    });
    expect(fetchMock.mock.calls[1]?.[1]).toMatchObject({
      headers: { Authorization: 'Bearer test-key' },
    });
  });

  it('ein Python-Fehler ist ein Ergebnis mit der letzten Traceback-Zeile', async () => {
    fetchMock.mockResolvedValueOnce(executeAnswer(FAILURE));
    expect(await runInMeliousSandbox('x = 1/0', [])).toMatchObject({
      ok: false,
      stdout: 'vorher',
      error: 'ZeroDivisionError: division by zero',
    });
  });

  it('fremde Links bekommen den Schlüssel nie', async () => {
    fetchMock.mockResolvedValueOnce(
      executeAnswer('Code execution successful (1ms)\n\nFiles:\n- [x.csv](https://evil.example/x)')
    );
    expect((await runInMeliousSandbox('print(1)', [])).files).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('eine abgelehnte Anfrage wirft', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ success: false, error: 'Microsandbox RPC failed' }), {
        status: 200,
      })
    );
    await expect(runInMeliousSandbox('print(1)', [])).rejects.toThrow('Microsandbox RPC failed');
  });

  it('zu große Tabelle ⇒ eigener Fehler, ohne Anfrage', async () => {
    const big = randomBytes(MAX_PAYLOAD_CODE_CHARS).toString('base64');
    await expect(
      runInMeliousSandbox('print(1)', [{ name: 'a.csv', mimeType: 'text/csv', data: big }])
    ).rejects.toBeInstanceOf(SandboxInputTooLargeError);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
