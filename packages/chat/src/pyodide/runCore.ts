/**
 * Platform-neutral core of the Python interpreter run: package loading,
 * spreadsheet-engine install, file staging, sanitization, harness execution
 * and result assembly. The apps/web worker is a thin postMessage wrapper
 * around this; the Node integration tests drive the SAME code against the
 * real Pyodide runtime + vendored wheels, so the execution path is covered
 * without a live browser session.
 *
 * Dependency-free (type-only imports) so the worker's module graph stays lean.
 */

import { buildFileSetup, isXls, isXlsx, sanitizePythonCode } from '@gruenerator/shared/python';

import { detectPyodidePackages } from '../lib/pyodidePackages';

import type { CodeExecutionResult, PythonFile } from '../stores/chatConfigStore';

// Minimal typed facade over the handful of Pyodide APIs we use — pyodide's own
// .d.ts types several of these (FS, setStdout) loosely as `any`, which trips
// the no-unsafe-* lint rules. One boundary cast at the caller keeps call
// sites typed.
export interface PyRuntime {
  loadPackage(
    names: string[],
    options?: { checkIntegrity: true; errorCallback: (message: string) => void }
  ): Promise<unknown>;
  FS: { writeFile(path: string, data: Uint8Array): void };
  setStdout(opts: { batched: (s: string) => void }): void;
  setStderr(opts: { batched: (s: string) => void }): void;
  globals: { set(key: string, value: unknown): void };
  runPythonAsync(code: string): Promise<unknown>;
}

// The spreadsheet engines aren't in pyodide-lock.json, so they can't be
// loadPackage()-ed. They are vendored as pure-Python wheels under /pyodide/
// (see apps/web/scripts/setup-pyodide.mjs) and installed once per runtime via
// micropip, deps disabled so nothing is fetched from PyPI — the offline
// guarantee holds. Each engine is installed only when a file of its format is
// present: .xlsx → openpyxl (+ et_xmlfile) · .xls → xlrd
export const ENGINE_WHEEL_FILES = {
  xlsx: ['et_xmlfile-2.0.0-py3-none-any.whl', 'openpyxl-3.1.5-py2.py3-none-any.whl'],
  xls: ['xlrd-2.0.2-py2.py3-none-any.whl'],
} as const;

export type SpreadsheetEngine = keyof typeof ENGINE_WHEEL_FILES;

export interface RunCoreOptions {
  onProgress?: (message: string) => void;
  /** Resolves an engine wheel file name to a micropip-installable URL/path.
   *  Browser worker: `(f) => '/pyodide/' + f`. Node tests stage the wheels
   *  into the pyodide FS and return `emfs:` paths. */
  resolveWheelUrl: (fileName: string) => string;
}

// Engines installed per runtime instance — a WeakMap (not module state) so a
// recreated runtime (e.g. after a timeout kill) installs them again.
const installedEnginesByRuntime = new WeakMap<PyRuntime, Set<SpreadsheetEngine>>();

// Pyodide resolves loadPackage() even when a download failed and only reports it,
// so the run would die later on a misleading ModuleNotFoundError.
async function loadPackages(py: PyRuntime, names: string[]): Promise<void> {
  const failed: string[] = [];
  await py.loadPackage(names, {
    // The default only without an options object. Leaving it out here would load
    // the wheels without checking them against the lock file.
    checkIntegrity: true,
    errorCallback: (message) => {
      const name = /^The following error occurred while loading (.+):$/.exec(message)?.[1];
      if (name) failed.push(name);
    },
  });
  if (failed.length) {
    throw new Error(
      `Python-Pakete konnten nicht geladen werden (${failed.join(', ')}). Prüfe die Internetverbindung und ob ein Update bereitsteht.`
    );
  }
}

async function ensureSpreadsheetEngine(
  py: PyRuntime,
  engine: SpreadsheetEngine,
  opts: RunCoreOptions
): Promise<void> {
  let installed = installedEnginesByRuntime.get(py);
  if (!installed) {
    installed = new Set();
    installedEnginesByRuntime.set(py, installed);
  }
  if (installed.has(engine)) return;
  opts.onProgress?.('Tabellen-Unterstützung wird geladen …');
  await loadPackages(py, ['micropip']);
  const wheels = ENGINE_WHEEL_FILES[engine].map((f) => `'${opts.resolveWheelUrl(f)}'`).join(',');
  await py.runPythonAsync(`import micropip\nawait micropip.install([${wheels}], deps=False)`);
  installed.add(engine);
}

// Runs setup + user code in a shared namespace, then serialises every open
// matplotlib figure to a base64 PNG. matplotlib is collected only if it was
// loaded (per-need): MPLBACKEND=AGG is set before any import so a user's
// `import matplotlib.pyplot` picks the headless backend; the figure pass is
// guarded so snippets that never touch matplotlib don't require the wheel.
// The trailing json.dumps is the value runPythonAsync returns.
const HARNESS = `
import os, json, base64
os.environ.setdefault('MPLBACKEND', 'AGG')

# Persistent namespace across runs (Jupyter/OpenWebUI semantics): follow-up
# code blocks in the same conversation routinely reference variables defined
# by earlier blocks ("NameError: name 'top' is not defined" in beta). The
# setup snippet re-executes each run, so \`df\` always reflects the CURRENT
# turn's file even though older variables stay alive.
try:
    _gruen_ns
except NameError:
    _gruen_ns = {}
try:
    _gruen_files_fp
except NameError:
    _gruen_files_fp = None

# The worker is a page-lifetime singleton, so without a reset seam the
# namespace (and old files in the FS) would leak ACROSS THREADS: switching to
# a different spreadsheet could silently compute with the previous thread's
# variables. The input-file fingerprint (names+sizes) is the session key —
# when it changes, wipe the namespace and every stale file in the cwd.
if __files_fp != _gruen_files_fp:
    _gruen_ns = {}
    _gruen_files_fp = __files_fp
    _keep = set(__input_files)
    for _n in os.listdir('.'):
        if _n not in _keep and os.path.isfile(_n):
            try:
                os.remove(_n)
            except OSError:
                pass
_ns = _gruen_ns

# Snapshot the working directory (name → mtime) so files the USER CODE writes
# (exports like df.to_csv('export.csv')) can be collected afterwards — new OR
# re-written files count, so re-running an export in the same session still
# surfaces the download. Input files are staged fresh every run (their mtime
# changes), so they are excluded by name via __input_files.
_before = {}
for _n in os.listdir('.'):
    try:
        _before[_n] = os.path.getmtime(_n)
    except OSError:
        pass

# Keep the code we run in _ns away from the browser-bridge modules: 'js' and
# its relatives hand out JS objects, and from there fetch() and eval.
#
# Defence in depth, NOT the security boundary. Code inside the same Pyodide
# instance can always find its way back to a JS object (gc, closures, event
# loop internals). What actually keeps generated code off the network and away
# from the session is the worker's Content-Security-Policy (apps/web/Dockerfile,
# guarded by pythonInterpreterCsp.vitest.ts).
#
# A finder at the front of sys.meta_path refuses the bridge modules while it is
# armed — only around the exec calls below, so micropip and pyodide's own
# imports outside that window keep working. Being a finder, it catches
# \`import\`, __import__ and importlib.import_module alike and does not care
# what __name__ the caller claims. A finder only sees modules that are not in
# sys.modules yet, so the loaded bridge modules leave sys.modules for the same
# window and come back afterwards.
import sys
_GRUEN_BRIDGE = ('js', 'pyodide_js', 'pyodide', '_pyodide', '_pyodide_core')
_gruen_blocker = next((_f for _f in sys.meta_path if getattr(_f, '_gruen_bridge_blocker', False)), None)
if _gruen_blocker is None:
    class _GruenBridgeBlocker:
        _gruen_bridge_blocker = True
        armed = False

        @classmethod
        def find_spec(cls, name, path=None, target=None):
            if cls.armed and name.split('.')[0] in _GRUEN_BRIDGE:
                raise ImportError(f"Das Modul '{name}' ist im Interpreter nicht erlaubt.")
            return None

    _gruen_blocker = _GruenBridgeBlocker
    sys.meta_path.insert(0, _gruen_blocker)

_gruen_hidden = {
    _k: sys.modules.pop(_k) for _k in list(sys.modules) if _k.split('.')[0] in _GRUEN_BRIDGE
}
_gruen_blocker.armed = True
try:
    # The pandas pre-load is a precondition only for code that USES it.
    # Form-fill code opens the workbook itself with openpyxl and never touches
    # df or sheets, so a read_excel that chokes on a form layout must not kill
    # that run. Code that does reference them still gets the original error
    # raised — swallowing it there would replace a precise "Unsupported format"
    # with a baffling NameError.
    if __setup_code:
        try:
            exec(__setup_code, _ns)
        except Exception as _gruen_setup_err:
            import re as _gruen_re
            # Doubled backslashes: this harness lives in a JS template literal,
            # where a lone \\b is the backspace escape and would never reach Python.
            if _gruen_re.search(r'\\b(df|sheets)\\b', __user_code):
                raise
            print("Hinweis: Die Tabelle konnte nicht als DataFrame vorgeladen werden: " + str(_gruen_setup_err))

    # Jupyter semantics for the last statement: a bare trailing expression
    # (df.describe(), 1 + 1) prints its repr instead of vanishing — models on
    # the legacy path routinely omit the print().
    import ast
    _tree = ast.parse(__user_code)
    if _tree.body and isinstance(_tree.body[-1], ast.Expr):
        _last = ast.Expression(_tree.body[-1].value)
        _tree.body = _tree.body[:-1]
        exec(compile(_tree, '<gruenerator>', 'exec'), _ns)
        _val = eval(compile(_last, '<gruenerator>', 'eval'), _ns)
        if _val is not None:
            print(repr(_val))
    else:
        exec(compile(_tree, '<gruenerator>', 'exec'), _ns)
finally:
    _gruen_blocker.armed = False
    sys.modules.update(_gruen_hidden)

_figures = []
try:
    import io
    import matplotlib.pyplot as plt
    for _num in plt.get_fignums():
        _fig = plt.figure(_num)
        _buf = io.BytesIO()
        _fig.savefig(_buf, format='png', bbox_inches='tight', dpi=100)
        _figures.append(base64.b64encode(_buf.getvalue()).decode('ascii'))
    plt.close('all')
except ImportError:
    pass

# Files written by this run (new or re-written) — capped (5 files / 10 MB
# total) so the postMessage payload stays bounded.
_files = []
_total = 0
_inputs = set(__input_files)
for _name in sorted(os.listdir('.')):
    if len(_files) >= 5:
        break
    if _name in _inputs:
        continue
    try:
        if not os.path.isfile(_name):
            continue
        _m = os.path.getmtime(_name)
        if _name in _before and _before[_name] == _m:
            continue
        _size = os.path.getsize(_name)
        if _total + _size > 10 * 1024 * 1024:
            continue
        with open(_name, 'rb') as _f:
            _files.append({'name': _name, 'b64': base64.b64encode(_f.read()).decode('ascii')})
        _total += _size
    except OSError:
        pass

json.dumps({'figures': _figures, 'files': _files})
`;

/**
 * Execute one snippet against a loaded Pyodide runtime: sanitize the code,
 * load required packages + spreadsheet engines, stage the files, run the
 * harness and return the structured result. Never throws — errors come back
 * as `ok: false` results, mirroring the worker protocol.
 */
export async function runPythonCore(
  py: PyRuntime,
  rawCode: string,
  files: PythonFile[],
  opts: RunCoreOptions
): Promise<CodeExecutionResult> {
  // LLM-generated code sometimes carries typographic quotes / NBSP, which
  // Python rejects ("unterminated string literal") — normalize before exec.
  const code = sanitizePythonCode(rawCode);
  const started = Date.now();
  let stdout = '';

  try {
    // Load only the packages this snippet imports (per-need). A CSV upload uses
    // pandas in the setup harness even if the user code doesn't import it.
    const packages = detectPyodidePackages(code);
    if (files.length && !packages.includes('pandas')) packages.push('pandas');
    // openpyxl needs Pillow to carry a workbook's IMAGES through a
    // load→save round trip. Without it every embedded logo — which is to say
    // the letterhead of essentially every party template — is silently dropped
    // from the filled file. Only loaded when the code really uses openpyxl, so
    // the far more common read-a-sheet-with-pandas path keeps its start-up time.
    if (/\bopenpyxl\b/.test(code) && !packages.includes('pillow')) packages.push('pillow');
    if (packages.length) {
      opts.onProgress?.('Pakete werden geladen …');
      await loadPackages(py, packages);
    }

    // Spreadsheet engines are loadPackage-incompatible → install via micropip
    // only for the formats actually present, before the harness runs read_excel.
    // The import check covers code that WRITES an .xlsx without one being
    // attached (form fills save under a new name; "bau mir eine Tabelle" has no
    // input file at all) — the file-based check alone would leave openpyxl
    // uninstalled and the run would die on `import openpyxl`.
    if (files.some((f) => isXlsx(f.name, f.mimeType)) || /\bopenpyxl\b/.test(code)) {
      await ensureSpreadsheetEngine(py, 'xlsx', opts);
    }
    if (files.some((f) => isXls(f.name, f.mimeType))) {
      await ensureSpreadsheetEngine(py, 'xls', opts);
    }

    stdout = '';
    py.setStdout({ batched: (s) => (stdout += s + '\n') });
    py.setStderr({ batched: (s) => (stdout += s + '\n') });

    for (const file of files) {
      py.FS.writeFile(file.name, new Uint8Array(file.bytes));
    }

    py.globals.set('__user_code', code);
    py.globals.set(
      '__setup_code',
      files.length ? buildFileSetup(files[0].name, files[0].mimeType) : ''
    );
    // Staged fresh every run (mtime changes), so the harness excludes them
    // from the output-file collection by name.
    py.globals.set(
      '__input_files',
      files.map((f) => f.name)
    );
    // Session key for the namespace-reset seam: a different file set (thread
    // switch, replaced upload) wipes the persistent namespace + stale files.
    py.globals.set(
      '__files_fp',
      files
        .map((f) => `${f.name}:${f.bytes.byteLength}`)
        .sort()
        .join('|')
    );

    const harnessJson = (await py.runPythonAsync(HARNESS)) as string;
    const harnessResult = JSON.parse(harnessJson) as {
      figures: string[];
      files: Array<{ name: string; b64: string }>;
    };

    return {
      ok: true,
      stdout,
      figures: harnessResult.figures,
      files: harnessResult.files.map((f) => ({ name: f.name, base64: f.b64 })),
      error: null,
      traceback: null,
      durationMs: Date.now() - started,
    };
  } catch (err) {
    const traceback = err instanceof Error ? err.message : String(err);
    const lines = traceback.trim().split('\n');
    return {
      ok: false,
      stdout,
      figures: [],
      files: [],
      error: lines[lines.length - 1] || 'Unbekannter Fehler',
      traceback,
      durationMs: Date.now() - started,
    };
  }
}
