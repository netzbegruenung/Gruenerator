import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import * as shim from './mistral-voice-components.js';

// metro.config.js hands the SDK's voice agent this shim instead of the models
// barrel. A name the agent imports but the shim lacks is `undefined` at runtime
// in Metro, not an error: voice calls would break only on a device.
describe('mistral-voice-components shim', () => {
  it('exports every schema the voice agent imports from the barrel', () => {
    const sdkRoot = path.dirname(
      createRequire(import.meta.url).resolve('@mistralai/mistralai/package.json')
    );
    const dir = path.join(sdkRoot, 'esm/extra/voice-agents');
    const needed = ['tools.js', 'events.js'].flatMap((file) => {
      const source = readFileSync(path.join(dir, file), 'utf8');
      const block = /import \{([^}]*)\} from "\.\.\/\.\.\/models\/components\/index\.js"/.exec(
        source
      );
      return (block?.[1] ?? '')
        .split(',')
        .map((name) => name.trim())
        .filter(Boolean);
    });

    expect(needed.length).toBeGreaterThan(0);
    expect(needed.filter((name) => !(name in shim))).toEqual([]);
  });
});
