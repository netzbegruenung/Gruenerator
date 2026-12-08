import { describe, expect, it } from 'vitest';

import { FRAME_TOOL_SCHEMA, frameCellSchema } from '../describeFrames.js';

describe('FRAME_TOOL_SCHEMA', () => {
  it('requires every field the answer is checked against', () => {
    // Without `required` the Cortecs fallback left out position and text_im_bild,
    // and every KI-Schnitt failed while viewing the material (08.12.2026).
    expect([...FRAME_TOOL_SCHEMA.properties.zellen.items.required].sort()).toEqual(
      Object.keys(frameCellSchema.shape).sort()
    );
  });
});
