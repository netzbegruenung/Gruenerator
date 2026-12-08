import { describe, expect, it } from 'vitest';

import { frameCellSchema, frameToolSchema } from '../describeFrames.js';

describe('frameToolSchema', () => {
  it('requires every field the answer is checked against', () => {
    // Without `required` the Cortecs fallback left out position and text_im_bild,
    // and every KI-Schnitt failed while viewing the material (08.12.2026).
    expect([...frameToolSchema(9).properties.zellen.items.required].sort()).toEqual(
      Object.keys(frameCellSchema.shape).sort()
    );
  });

  it('pins the number of cells to the frames on the sheet', () => {
    // A sheet with 8 frames in a 3×3 grid was answered with 16 cells now and then.
    expect(frameToolSchema(8).properties.zellen).toMatchObject({ minItems: 8, maxItems: 8 });
  });
});
