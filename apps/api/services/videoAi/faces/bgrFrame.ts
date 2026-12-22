import sharp from 'sharp';

import { type BgrFrame } from './yunet.js';

/** An image file as the detector reads it: upright, without alpha, bgr24. */
export async function toBgr(image: Buffer): Promise<BgrFrame> {
  const { data, info } = await sharp(image)
    .rotate()
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  // sharp hands out greyscale as 3 channels too; anything else would be a garbled
  // frame without a face in it, so it throws instead of finding nothing.
  if (info.channels !== 3) throw new Error(`unexpected ${info.channels} channels`);
  const bgr = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i += 3) {
    bgr[i] = data[i + 2];
    bgr[i + 1] = data[i + 1];
    bgr[i + 2] = data[i];
  }
  return { data: bgr, width: info.width, height: info.height };
}
