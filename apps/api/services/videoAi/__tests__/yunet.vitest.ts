import { describe, expect, it, vi } from 'vitest';

import {
  createRetryingLoader,
  decodeYunet,
  letterbox,
  loadYunet,
  SESSION_RETRY_MS,
  YUNET_INPUT,
} from '../faces/yunet.js';

const STRIDES = [8, 16, 32] as const;

function emptyOutputs(): Record<string, Float32Array> {
  const out: Record<string, Float32Array> = {};
  for (const s of STRIDES) {
    const n = (YUNET_INPUT / s) ** 2;
    out[`cls_${s}`] = new Float32Array(n);
    out[`obj_${s}`] = new Float32Array(n);
    out[`bbox_${s}`] = new Float32Array(n * 4);
    out[`kps_${s}`] = new Float32Array(n * 10);
  }
  return out;
}

function setCell(
  out: Record<string, Float32Array>,
  stride: number,
  i: number,
  cls: number,
  obj: number,
  bbox: number[]
) {
  out[`cls_${stride}`][i] = cls;
  out[`obj_${stride}`][i] = obj;
  bbox.forEach((v, k) => {
    out[`bbox_${stride}`][i * 4 + k] = v;
  });
}

describe('decodeYunet', () => {
  it('decodes one stride-8 cell into a box', () => {
    const out = emptyOutputs();
    setCell(out, 8, 10 * 80 + 20, 0.9, 0.9, [0.5, 0.5, Math.log(4), Math.log(4)]);
    const faces = decodeYunet(out);
    expect(faces).toHaveLength(1);
    expect(faces[0].score).toBeCloseTo(0.9, 5);
    expect(faces[0].x).toBeCloseTo(20.5 * 8 - 16, 3);
    expect(faces[0].y).toBeCloseTo(10.5 * 8 - 16, 3);
    expect(faces[0].w).toBeCloseTo(32, 3);
    expect(faces[0].landmarks).toHaveLength(5);
  });

  it('keeps the stronger of two overlapping candidates', () => {
    const out = emptyOutputs();
    const box = [0.5, 0.5, Math.log(4), Math.log(4)];
    setCell(out, 8, 10 * 80 + 20, 0.9, 0.9, box);
    setCell(out, 8, 10 * 80 + 21, 0.7, 0.7, box);
    const faces = decodeYunet(out);
    expect(faces).toHaveLength(1);
    expect(faces[0].score).toBeCloseTo(0.9, 5);
  });

  it('drops candidates below the score threshold', () => {
    const out = emptyOutputs();
    setCell(out, 8, 10 * 80 + 20, 0.3, 0.3, [0.5, 0.5, Math.log(4), Math.log(4)]);
    expect(decodeYunet(out)).toEqual([]);
  });
});

describe('letterbox', () => {
  it('scales the long side to 640 and pads bottom/right with zeros', () => {
    const w = 320;
    const h = 180;
    const data = new Uint8Array(w * h * 3).fill(7);
    data[0] = 11; // B of pixel (0,0)
    const { tensor, scale } = letterbox({ data, width: w, height: h });
    expect(scale).toBe(2);
    expect(tensor.length).toBe(3 * 640 * 640);
    expect(tensor[0]).toBe(11);
    const row400 = tensor.subarray(400 * 640, 401 * 640);
    expect(row400.every((v) => v === 0)).toBe(true);
  });
});

describe('yunet runtime smoke', () => {
  it('runs the real model on a black frame and finds nothing', async () => {
    const detector = await loadYunet();
    expect(detector).not.toBeNull();
    const faces = await detector!.detect({
      data: new Uint8Array(640 * 360 * 3),
      width: 640,
      height: 360,
    });
    expect(faces).toEqual([]);
  });
});

describe('createRetryingLoader', () => {
  it('returns null on failure, skips retries inside the window, retries after it', async () => {
    let clock = 1000;
    const load = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error('EMFILE'))
      .mockResolvedValue('session');
    const get = createRetryingLoader(load, { now: () => clock });

    expect(await get()).toBeNull();
    expect(load).toHaveBeenCalledTimes(1);

    clock += SESSION_RETRY_MS - 1;
    expect(await get()).toBeNull();
    expect(load).toHaveBeenCalledTimes(1);

    clock += 1;
    expect(await get()).toBe('session');
    expect(load).toHaveBeenCalledTimes(2);

    expect(await get()).toBe('session');
    expect(load).toHaveBeenCalledTimes(2);
  });
});
