import { describe, expect, it } from 'vitest';

import { parseCpuMax, parseMemoryMax } from './hardware.js';

describe('cgroup limits', () => {
  it('turns a cpu quota into cores', () => {
    expect(parseCpuMax('400000 100000')).toBe(4);
    expect(parseCpuMax('max 100000')).toBeNull();
    expect(parseCpuMax(null)).toBeNull();
  });

  it('reads a memory limit in bytes', () => {
    expect(parseMemoryMax('6442450944')).toBe(6442450944);
    expect(parseMemoryMax('max')).toBeNull();
  });
});
