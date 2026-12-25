import { describe, expect, it, vi } from 'vitest';

import { runPythonCore, type PyRuntime } from './runCore';

function fakeRuntime(loadPackage: PyRuntime['loadPackage']): PyRuntime {
  return {
    loadPackage,
    FS: { writeFile: vi.fn() },
    setStdout: vi.fn(),
    setStderr: vi.fn(),
    globals: { set: vi.fn() },
    runPythonAsync: vi.fn(async () => JSON.stringify({ figures: [], files: [] })),
  };
}

const run = (py: PyRuntime) =>
  runPythonCore(py, 'import pandas', [], { resolveWheelUrl: (file) => file });

describe('package loading', () => {
  // Pyodide drops the check as soon as it gets an options object without it.
  it('always checks packages against the lock file', async () => {
    const loadPackage = vi.fn<PyRuntime['loadPackage']>(async () => []);
    expect((await run(fakeRuntime(loadPackage))).ok).toBe(true);
    expect(loadPackage).toHaveBeenCalledWith(
      ['pandas'],
      expect.objectContaining({ checkIntegrity: true })
    );
  });

  it('names the packages that failed instead of running without them', async () => {
    const py = fakeRuntime(async (_names, options) => {
      options?.errorCallback('The following error occurred while loading numpy:');
      options?.errorCallback('Failed to fetch');
    });
    const result = await run(py);
    expect(result.ok).toBe(false);
    expect(result.error).toContain('konnten nicht geladen werden (numpy)');
    expect(py.runPythonAsync).not.toHaveBeenCalled();
  });
});
