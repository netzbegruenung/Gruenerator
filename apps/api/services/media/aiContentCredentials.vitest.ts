import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

import { AI_CONTENT_CREDENTIALS, embedAiContentCredentials } from './aiContentCredentials.js';

async function solid(format: 'png' | 'jpeg' | 'webp'): Promise<Buffer> {
  const base = sharp({ create: { width: 32, height: 32, channels: 3, background: '#005437' } });
  return base.toFormat(format).toBuffer();
}

describe('embedAiContentCredentials', () => {
  // Der Punkt der ganzen Übung: die Kennzeichnung muss auch dann in der Datei
  // stehen, wenn das sichtbare Wasserzeichen abgewählt wurde (Art. 50 Abs. 2
  // KI-VO). Der Test prüft deshalb den rohen, unbeschrifteten Puffer.
  it.each(['png', 'jpeg', 'webp'] as const)(
    'schreibt DigitalSourceType in %s und behält das Format',
    async (format) => {
      const out = await embedAiContentCredentials(await solid(format));
      const meta = await sharp(out).metadata();

      expect(meta.format).toBe(format === 'jpeg' ? 'jpeg' : format);
      expect(meta.xmp?.toString('utf8')).toContain(AI_CONTENT_CREDENTIALS.digitalSourceType);
    }
  );

  // FLUX liefert JPEG mit Qualität 92: ein Neukodieren über sharp (Vorgabe 80)
  // würde jedes erzeugte Bild sichtbar verschlechtern.
  it.each(['png', 'jpeg', 'webp'] as const)(
    'lässt die Bilddaten von %s bitgleich',
    async (format) => {
      const input = await solid(format);
      const out = await embedAiContentCredentials(input);
      const [before, after] = await Promise.all([
        sharp(input).raw().toBuffer(),
        sharp(out).raw().toBuffer(),
      ]);
      expect(after.equals(before)).toBe(true);
      expect(out.length).toBeGreaterThan(input.length);
    }
  );

  // Zweimal eingebettet (Quelle + `applyKiLabel` ohne Wasserzeichen) bleibt es ein Paket.
  it.each(['png', 'jpeg', 'webp'] as const)(
    'ersetzt ein vorhandenes Paket in %s',
    async (format) => {
      const once = await embedAiContentCredentials(await solid(format));
      const twice = await embedAiContentCredentials(once);
      expect(twice.equals(once)).toBe(true);
      const packets = twice.toString('latin1').split('<x:xmpmeta').length - 1;
      expect(packets).toBe(1);
    }
  );

  it('setzt das Paket in ein JPEG mit EXIF, ohne das EXIF zu verlieren', async () => {
    const withExif = await sharp(await solid('jpeg'))
      .withExif({ IFD0: { Copyright: 'Fotograf*in' } })
      .jpeg()
      .toBuffer();
    const meta = await sharp(await embedAiContentCredentials(withExif)).metadata();
    expect(meta.xmp?.toString('utf8')).toContain(AI_CONTENT_CREDENTIALS.digitalSourceType);
    expect(meta.exif?.toString('latin1')).toContain('Fotograf*in');
  });

  it('gibt den Puffer unverändert zurück, wenn er kein Bild ist', async () => {
    const junk = Buffer.from('kein bild');
    expect(await embedAiContentCredentials(junk)).toBe(junk);
  });
});
