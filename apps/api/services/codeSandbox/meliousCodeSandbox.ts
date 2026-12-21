/**
 * Python in Melious' code-execution sandbox (`/v1/tools/code-execution/execute`).
 *
 * The sandbox takes nothing but a code string: no file upload reaches it (the
 * Files API is for batches), no network inside. So the input files travel IN the
 * code, base64 of zlib-compressed bytes, and are written to the working
 * directory before the harness runs. Above ~100 KB of code the sandbox answers
 * HTTP 500 (measured 19.12.2026: 90 KB ran, 120 KB failed), hence
 * `MAX_PAYLOAD_CODE_CHARS`.
 *
 * The answer is Markdown, not fields: "Console:", "Stderr:", "Error:",
 * "Images:" and "Files:" sections; files written to `/output/` come back as
 * links under `/v1/code/artifacts/<id>`, readable only with our key. The harness
 * therefore copies everything the user code wrote into `/output/`, and the
 * links are downloaded here before the bytes leave this module.
 */
import { deflateSync } from 'node:zlib';

import { buildFileSetup, sanitizePythonCode } from '@gruenerator/shared/python';

import { env } from '../../config/env.js';
import { createLogger } from '../../utils/logger.js';
import { MELIOUS_BASE_URL } from '../ai/providerInstances.js';

const log = createLogger('MeliousCodeSandbox');

const EXECUTE_URL = `${MELIOUS_BASE_URL}/tools/code-execution/execute`;
const ARTIFACT_URL_PREFIX = `${MELIOUS_BASE_URL}/code/artifacts/`;
/** Measured ceiling ~100 KB; headroom for the harness and JSON escaping. */
export const MAX_PAYLOAD_CODE_CHARS = 80_000;
const EXECUTE_TIMEOUT_MS = 60_000;
const ARTIFACT_TIMEOUT_MS = 20_000;
/** Same caps as the browser harness (runCore.ts): 5 files, 10 MB in total. */
const MAX_OUTPUT_FILES = 5;
const MAX_OUTPUT_BYTES = 10 * 1024 * 1024;

export interface SandboxInputFile {
  name: string;
  mimeType: string;
  /** Raw base64, no data: prefix. */
  data: string;
}

export interface SandboxRunResult {
  ok: boolean;
  stdout: string;
  /** Last line of the traceback, like the browser's `error`. */
  error: string | null;
  figures: string[];
  files: Array<{ name: string; base64: string }>;
}

export class SandboxInputTooLargeError extends Error {
  constructor(chars: number) {
    super(`Die Tabelle ist für die Berechnung auf dem Server zu groß (${chars} Zeichen).`);
    this.name = 'SandboxInputTooLargeError';
  }
}

export function isMeliousSandboxConfigured(): boolean {
  return !!env.MELIOUS_API_KEY;
}

/**
 * The browser harness in sandbox form: stage the inputs, load `df` with the
 * shared setup snippet, run the user code with Jupyter semantics for a trailing
 * expression, then hand every new file and open figure to `/output/`.
 * Input file names go through `os.path.basename` — they are upload names.
 */
export function buildSandboxProgram(code: string, files: readonly SandboxInputFile[]): string {
  const inputs = files.map((f) => ({
    name: f.name,
    blob: deflateSync(Buffer.from(f.data, 'base64')).toString('base64'),
  }));
  const setup = files[0] ? buildFileSetup(files[0].name, files[0].mimeType) : '';
  return `import os, json, base64, zlib, ast, shutil
os.environ.setdefault('MPLBACKEND', 'AGG')
__inputs = json.loads(${JSON.stringify(JSON.stringify(inputs))})
__names = set()
for __f in __inputs:
    __n = os.path.basename(__f['name'])
    __names.add(__n)
    with open(__n, 'wb') as __fh:
        __fh.write(zlib.decompress(base64.b64decode(__f['blob'])))
__user_code = ${JSON.stringify(sanitizePythonCode(code))}
__setup_code = ${JSON.stringify(setup)}
__before = {__n: os.path.getmtime(__n) for __n in os.listdir('.') if os.path.isfile(__n)}
_ns = {}
if __setup_code:
    try:
        exec(__setup_code, _ns)
    except Exception as __err:
        import re as __re
        if __re.search(r'\\b(df|sheets)\\b', __user_code):
            raise
        print("Hinweis: Die Tabelle konnte nicht als DataFrame vorgeladen werden: " + str(__err))
__tree = ast.parse(__user_code)
if __tree.body and isinstance(__tree.body[-1], ast.Expr):
    __last = ast.Expression(__tree.body[-1].value)
    __tree.body = __tree.body[:-1]
    exec(compile(__tree, '<gruenerator>', 'exec'), _ns)
    __val = eval(compile(__last, '<gruenerator>', 'eval'), _ns)
    if __val is not None:
        print(repr(__val))
else:
    exec(compile(__tree, '<gruenerator>', 'exec'), _ns)
os.makedirs('/output', exist_ok=True)
for __n in sorted(os.listdir('.')):
    if __n in __names or not os.path.isfile(__n):
        continue
    if __n in __before and __before[__n] == os.path.getmtime(__n):
        continue
    shutil.copy(__n, os.path.join('/output', __n))
try:
    import matplotlib.pyplot as __plt
    for __i, __num in enumerate(__plt.get_fignums()):
        __plt.figure(__num).savefig('/output/__figure_%d.png' % __i, format='png', bbox_inches='tight', dpi=100)
    __plt.close('all')
except ImportError:
    pass
`;
}

interface ParsedResult {
  succeeded: boolean;
  console: string;
  stderr: string;
  error: string;
  links: Array<{ name: string; url: string }>;
}

const SECTION_RE = /^(Console|Stderr|Error|Images|Files):$/;

/** Splits the Markdown answer into its sections. Exported for the tests. */
export function parseSandboxResult(result: string): ParsedResult {
  const lines = result.split('\n');
  const sections: Record<string, string[]> = {};
  let current: string | null = null;
  for (const line of lines.slice(1)) {
    const header = SECTION_RE.exec(line.trim());
    if (header?.[1]) {
      current = header[1];
      sections[current] = [];
    } else if (current) {
      sections[current]?.push(line);
    }
  }
  const text = (name: string): string => (sections[name] ?? []).join('\n').trim();
  const links: Array<{ name: string; url: string }> = [];
  for (const name of ['Images', 'Files']) {
    for (const match of text(name).matchAll(/!?\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g)) {
      if (match[1] && match[2]) links.push({ name: match[1], url: match[2] });
    }
  }
  return {
    succeeded: /^Code execution successful\b/.test(lines[0]?.trim() ?? ''),
    console: text('Console'),
    stderr: text('Stderr'),
    error: text('Error'),
    links,
  };
}

async function downloadArtifact(url: string, apiKey: string): Promise<Buffer | null> {
  // Only our own sandbox's links get the key.
  if (!url.startsWith(ARTIFACT_URL_PREFIX)) return null;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(ARTIFACT_TIMEOUT_MS),
  });
  if (!res.ok) {
    log.warn(`[Sandbox] Artefakt nicht ladbar: HTTP ${res.status}`);
    return null;
  }
  return Buffer.from(await res.arrayBuffer());
}

/**
 * Runs `code` against `files` in the sandbox. Throws only when the sandbox is
 * unreachable or rejects the request; a Python error is a result with `ok: false`.
 */
export async function runInMeliousSandbox(
  code: string,
  files: readonly SandboxInputFile[]
): Promise<SandboxRunResult> {
  const apiKey = env.MELIOUS_API_KEY;
  if (!apiKey) throw new Error('MELIOUS_API_KEY ist nicht gesetzt.');
  const program = buildSandboxProgram(code, files);
  if (program.length > MAX_PAYLOAD_CODE_CHARS) throw new SandboxInputTooLargeError(program.length);

  const started = Date.now();
  const res = await fetch(EXECUTE_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ parameters: { code: program } }),
    signal: AbortSignal.timeout(EXECUTE_TIMEOUT_MS),
  });
  const body = (await res.json().catch(() => null)) as {
    success?: boolean;
    result?: string | null;
    error?: string | null;
  } | null;
  if (!res.ok || !body?.success || typeof body.result !== 'string') {
    throw new Error(
      `Sandbox antwortete HTTP ${res.status}: ${(body?.error ?? 'ohne Ergebnis').slice(0, 300)}`
    );
  }

  const parsed = parseSandboxResult(body.result);
  const stdout = [parsed.console, parsed.stderr].filter(Boolean).join('\n');
  if (!parsed.succeeded) {
    const lastLine = parsed.error.split('\n').filter(Boolean).pop() ?? 'Unbekannter Fehler';
    log.info(`[Sandbox] Lauf gescheitert nach ${Date.now() - started} ms: ${lastLine}`);
    return { ok: false, stdout, error: lastLine, figures: [], files: [] };
  }

  const figures: string[] = [];
  const outFiles: Array<{ name: string; base64: string }> = [];
  let total = 0;
  for (const link of parsed.links) {
    const bytes = await downloadArtifact(link.url, apiKey);
    if (!bytes) continue;
    if (/^__figure_\d+\.png$/.test(link.name)) {
      figures.push(bytes.toString('base64'));
      continue;
    }
    if (outFiles.length >= MAX_OUTPUT_FILES || total + bytes.length > MAX_OUTPUT_BYTES) continue;
    total += bytes.length;
    outFiles.push({ name: link.name, base64: bytes.toString('base64') });
  }
  log.info(
    `[Sandbox] Lauf ok in ${Date.now() - started} ms (${figures.length} Grafiken, ${outFiles.length} Dateien)`
  );
  return { ok: true, stdout, error: null, figures, files: outFiles };
}
