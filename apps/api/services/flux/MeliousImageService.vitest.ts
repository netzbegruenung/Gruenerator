/**
 * Melious ist eine reine Text-zu-Bild-Implementierung: Referenzbilder werden
 * GRUNDSÄTZLICH abgelehnt (werfen) — sie stillschweigend zu verwerfen, würde
 * ein völlig neues Bild malen und dafür abrechnen (Review #6639 Runde 4,
 * Plan docs/superpowers/plans/2026-12-15-de-modellkosten.md). Aufrufer mit
 * Referenzbildern wählen über `resolveImageEditModel` ein BFL-Modell.
 */
import { describe, expect, it, vi } from 'vitest';

import { MeliousImageService } from './MeliousImageService.js';

describe('MeliousImageService lehnt Referenzbilder ab', () => {
  const service = new MeliousImageService();

  it('generateFromImage wirft bei Referenzbild', async () => {
    await expect(
      service.generateFromImage('prompt', Buffer.from('jpeg-bytes'), 'image/jpeg')
    ).rejects.toThrow(/Referenzbilder werden abgelehnt/);
  });

  it('generateFromImages wirft bei Referenzen (mit Anzahl)', async () => {
    await expect(
      service.generateFromImages('prompt', [
        { buffer: Buffer.from('a'), mimeType: 'image/png' },
        { buffer: Buffer.from('b'), mimeType: 'image/png' },
      ])
    ).rejects.toThrow(/2 Referenzbild\(er\) abgelehnt/);
  });

  it('ohne Referenzbild fällt generateFromImage auf Text-zu-Bild zurück (kein Referenz-Fehler)', async () => {
    vi.stubEnv('MELIOUS_API_KEY', '');
    await expect(service.generateFromImage('prompt', Buffer.alloc(0))).rejects.toThrow(
      /MELIOUS_API_KEY/
    );
    vi.unstubAllEnvs();
  });
});
