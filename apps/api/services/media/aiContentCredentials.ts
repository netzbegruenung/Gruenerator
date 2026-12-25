/**
 * Maschinenlesbare KI-Kennzeichnung für erzeugte und bearbeitete Bilder
 * (Art. 50 Abs. 2 KI-VO).
 *
 * Geschrieben wird dort, wo ein Bildmodell ein Bild abliefert
 * (`FluxImageService.download`, `MeliousImageService.storeImage`), damit jeder
 * Weg dahinter — Chat, Studio, Sharepic-Creator, Mediathek — die Kennzeichnung
 * erbt. Wer das Bild danach durch `sharp` oder einen Canvas schickt, verliert
 * die Metadaten und muss erneut einbetten (`applyKiLabel`, Infografik-
 * Illustrationen). Freisteller und andere Standardbearbeitung eigener Fotos
 * bekommen keine Kennzeichnung.
 *
 * Wir schreiben `Iptc4xmpExt:DigitalSourceType = trainedAlgorithmicMedia` —
 * dieselbe IPTC-NewsCode-Vokabel, die auch die C2PA-Spezifikation in ihrer
 * `c2pa.actions`-Assertion für KI-erzeugte Inhalte verwendet, und die Meta,
 * Google, LinkedIn und die gängigen Bildredaktionen auslesen. Ein voll
 * signierter C2PA-Manifest-Block setzt ein Signaturzertifikat einer in der
 * C2PA-Trust-List geführten CA voraus; solange das nicht vorliegt, ist die
 * IPTC-Angabe die wirksame Kennzeichnung. Regeln: `docs/CLAUDE-ki-vo.md`.
 */

import { aiMarkerXmp, AI_SOURCE_TYPES, injectAiMarker } from '@gruenerator/contracts';
import sharp from 'sharp';

import { createLogger } from '../../utils/logger.js';

const log = createLogger('aiContentCredentials');

/** „Vollständig von einem trainierten Modell erzeugt"; Verbundwerke kennzeichnet der Canvas-Export. */
const SOURCE_TYPE = 'trainedAlgorithmicMedia';

/**
 * Schreibt die maschinenlesbare KI-Kennzeichnung in die Metadaten.
 *
 * PNG, JPEG und WebP bekommen das Paket byteweise eingesetzt (`injectAiMarker`)
 * — kein Neukodieren, die Bilddaten bleiben bitgleich. Andere Formate gehen über `sharp`.
 * Schlägt das fehl (unbekanntes Format, defekter Puffer), geben wir das Bild
 * unverändert zurück: ein Bild ohne Metadaten ist besser als gar keins.
 */
export async function embedAiContentCredentials(imageBuffer: Buffer): Promise<Buffer> {
  try {
    const direct = injectAiMarker(imageBuffer, SOURCE_TYPE);
    if (direct) return Buffer.from(direct.buffer);
    return await sharp(imageBuffer).withXmp(aiMarkerXmp(SOURCE_TYPE)).toBuffer();
  } catch (error) {
    log.warn('[aiContentCredentials] XMP konnte nicht geschrieben werden:', error);
    return imageBuffer;
  }
}

export const AI_CONTENT_CREDENTIALS = {
  digitalSourceType: AI_SOURCE_TYPES[SOURCE_TYPE].uri,
  credit: AI_SOURCE_TYPES[SOURCE_TYPE].credit,
} as const;
