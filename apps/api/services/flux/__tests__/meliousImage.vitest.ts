import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import sharp from 'sharp';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AI_CONTENT_CREDENTIALS } from '../../media/aiContentCredentials.js';
import { MeliousImageService, toMeliousSize } from '../MeliousImageService.js';

const tmpUploads = fs.mkdtempSync(path.join(os.tmpdir(), 'melious-'));
vi.mock('../../../config/uploadsRoot.js', () => ({
  uploadsPath: (...segments: string[]) => path.join(tmpUploads, ...segments),
}));

const RUN_LIVE = !!process.env.MELIOUS_API_KEY && !!process.env.RUN_LIVE_PROVIDER_TESTS;

describe('MeliousImageService — unit tests', () => {
  it.each([
    [1088, 1360, '1024x1024'],
    [1216, 1216, '1024x1024'],
    [1408, 1056, '1792x1024'],
    [1792, 1008, '1792x1024'],
    [1008, 1792, '1024x1792'],
    [768, 1360, '1024x1792'],
    [512, 512, '1024x1024'],
  ])('maps %ix%i to the supported size %s', (width, height, expected) => {
    expect(toMeliousSize(width, height)).toBe(expected);
  });

  it('throws when MELIOUS_API_KEY is not set', async () => {
    const original = process.env.MELIOUS_API_KEY;
    delete process.env.MELIOUS_API_KEY;
    try {
      await expect(new MeliousImageService().generateFromPrompt('test')).rejects.toThrow(
        'MELIOUS_API_KEY'
      );
    } finally {
      if (original) process.env.MELIOUS_API_KEY = original;
    }
  });

  describe('KI-Kennzeichnung', () => {
    afterEach(() => vi.unstubAllGlobals());

    // Jeder Weg hinter dem Modell (Chat, Studio, Sharepic-Creator) erbt die Datei
    // und den base64 von hier — beide müssen die Kennzeichnung tragen.
    it('bettet DigitalSourceType in Datei und base64 ein', async () => {
      const png = await sharp({
        create: { width: 16, height: 16, channels: 3, background: '#005437' },
      })
        .png()
        .toBuffer();
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => Response.json({ data: [{ b64_json: png.toString('base64') }] }))
      );
      const original = process.env.MELIOUS_API_KEY;
      process.env.MELIOUS_API_KEY = 'test';
      try {
        const { stored } = await new MeliousImageService().generateFromPrompt('Blatt', {
          output_format: 'png',
        });
        for (const buffer of [
          fs.readFileSync(stored.filePath),
          Buffer.from(stored.base64, 'base64'),
        ]) {
          const meta = await sharp(buffer).metadata();
          expect(meta.xmp?.toString('utf8')).toContain(AI_CONTENT_CREDENTIALS.digitalSourceType);
        }
      } finally {
        if (original) process.env.MELIOUS_API_KEY = original;
        else delete process.env.MELIOUS_API_KEY;
      }
    });
  });
});

describe.skipIf(!RUN_LIVE)(
  'MeliousImageService — integration tests (RUN_LIVE_PROVIDER_TESTS=1 + MELIOUS_API_KEY)',
  () => {
    it('generates an image from a prompt', async () => {
      const result = await new MeliousImageService().generateFromPrompt(
        'A green leaf on a white background',
        { width: 512, height: 512 }
      );

      expect(result.stored.base64).toBeTruthy();
      expect(result.stored.size).toBeGreaterThan(1000);
      expect(result.result.status).toBe('Ready');
    }, 60000);
  }
);
