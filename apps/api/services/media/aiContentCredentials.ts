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

import { crc32 } from 'node:zlib';

import sharp from 'sharp';

import { createLogger } from '../../utils/logger.js';

const log = createLogger('aiContentCredentials');

/** IPTC NewsCode für „vollständig von einem trainierten Modell erzeugt". */
const DIGITAL_SOURCE_TYPE =
  'http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia';

const CREDIT = 'KI-Generiert mit dem Grünerator';

/**
 * Ein XMP-Paket ohne Zeitstempel — der Puffer soll für dieselbe Eingabe
 * reproduzierbar sein, damit Caches und Tests nicht bei jedem Lauf abweichen.
 */
const XMP_PACKET = [
  '<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?>',
  '<x:xmpmeta xmlns:x="adobe:ns:meta/">',
  '<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">',
  '<rdf:Description rdf:about=""',
  ' xmlns:Iptc4xmpExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/"',
  ' xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/"',
  ' xmlns:dc="http://purl.org/dc/elements/1.1/"',
  ` Iptc4xmpExt:DigitalSourceType="${DIGITAL_SOURCE_TYPE}"`,
  ` photoshop:Credit="${CREDIT}">`,
  `<dc:rights><rdf:Alt><rdf:li xml:lang="x-default">${CREDIT}</rdf:li></rdf:Alt></dc:rights>`,
  '</rdf:Description>',
  '</rdf:RDF>',
  '</x:xmpmeta>',
  '<?xpacket end="w"?>',
].join('');

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_XMP_KEYWORD = 'XML:com.adobe.xmp';
const JPEG_XMP_NAMESPACE = Buffer.from('http://ns.adobe.com/xap/1.0/\0', 'latin1');

function pngChunk(type: string, data: Buffer): Buffer {
  const typeAndData = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const out = Buffer.alloc(8 + data.length + 4);
  out.writeUInt32BE(data.length, 0);
  typeAndData.copy(out, 4);
  out.writeUInt32BE(crc32(typeAndData), 8 + data.length);
  return out;
}

/** iTXt-Chunk mit dem XMP-Paket direkt hinter IHDR; ein vorhandenes XMP wird ersetzt. */
function injectPng(png: Buffer): Buffer | null {
  if (png.length < 8 || !png.subarray(0, 8).equals(PNG_SIGNATURE)) return null;
  // keyword \0, compression flag 0, method 0, language "" \0, translated keyword "" \0, text
  const itxt = pngChunk(
    'iTXt',
    Buffer.concat([
      Buffer.from(`${PNG_XMP_KEYWORD}\0\0\0\0\0`, 'latin1'),
      Buffer.from(XMP_PACKET, 'utf8'),
    ])
  );
  const parts: Buffer[] = [PNG_SIGNATURE];
  let offset = 8;
  let inserted = false;
  while (offset + 12 <= png.length) {
    const length = png.readUInt32BE(offset);
    const end = offset + 12 + length;
    if (end > png.length) return null;
    const type = png.toString('latin1', offset + 4, offset + 8);
    const isXmp =
      type === 'iTXt' &&
      png.toString('latin1', offset + 8, offset + 8 + PNG_XMP_KEYWORD.length + 1) ===
        `${PNG_XMP_KEYWORD}\0`;
    if (!isXmp) parts.push(png.subarray(offset, end));
    if (type === 'IHDR' && !inserted) {
      parts.push(itxt);
      inserted = true;
    }
    offset = end;
    if (type === 'IEND') break;
  }
  return inserted ? Buffer.concat(parts) : null;
}

/** APP1-Segment mit dem XMP-Paket hinter SOI und APP0; ein vorhandenes XMP wird ersetzt. */
function injectJpeg(jpeg: Buffer): Buffer | null {
  if (jpeg.length < 4 || jpeg[0] !== 0xff || jpeg[1] !== 0xd8) return null;
  const payload = Buffer.concat([JPEG_XMP_NAMESPACE, Buffer.from(XMP_PACKET, 'utf8')]);
  const app1 = Buffer.alloc(4 + payload.length);
  app1.writeUInt16BE(0xffe1, 0);
  app1.writeUInt16BE(payload.length + 2, 2);
  payload.copy(app1, 4);

  const parts: Buffer[] = [jpeg.subarray(0, 2)];
  let offset = 2;
  let inserted = false;
  // Nur die Marker-Segmente vor dem Bilddatenstrom (SOS) werden gelesen; ab dort bleibt alles, wie es ist.
  while (offset + 4 <= jpeg.length && jpeg[offset] === 0xff) {
    const marker = jpeg[offset + 1]!;
    if (marker === 0xda) break;
    const end = offset + 2 + jpeg.readUInt16BE(offset + 2);
    if (end > jpeg.length) return null;
    const isXmp =
      marker === 0xe1 &&
      jpeg.subarray(offset + 4, offset + 4 + JPEG_XMP_NAMESPACE.length).equals(JPEG_XMP_NAMESPACE);
    if (!inserted && marker !== 0xe0) {
      parts.push(app1);
      inserted = true;
    }
    if (!isXmp) parts.push(jpeg.subarray(offset, end));
    offset = end;
  }
  if (!inserted) parts.push(app1);
  parts.push(jpeg.subarray(offset));
  return Buffer.concat(parts);
}

/**
 * Schreibt die maschinenlesbare KI-Kennzeichnung in die Metadaten.
 *
 * PNG und JPEG bekommen das Paket byteweise eingesetzt — kein Neukodieren,
 * die Bilddaten bleiben bitgleich. Andere Formate gehen über `sharp`.
 * Schlägt das fehl (unbekanntes Format, defekter Puffer), geben wir das Bild
 * unverändert zurück: ein Bild ohne Metadaten ist besser als gar keins.
 */
export async function embedAiContentCredentials(imageBuffer: Buffer): Promise<Buffer> {
  try {
    const direct = injectPng(imageBuffer) ?? injectJpeg(imageBuffer);
    if (direct) return direct;
    return await sharp(imageBuffer).withXmp(XMP_PACKET).toBuffer();
  } catch (error) {
    log.warn('[aiContentCredentials] XMP konnte nicht geschrieben werden:', error);
    return imageBuffer;
  }
}

export const AI_CONTENT_CREDENTIALS = {
  digitalSourceType: DIGITAL_SOURCE_TYPE,
  credit: CREDIT,
} as const;
