/**
 * Der maschinenlesbare KI-Marker (Art. 50 Abs. 2 KI-VO) als reine Byte-Arbeit:
 * einsetzen und erkennen, ohne die Bilddaten neu zu kodieren. API und Browser
 * teilen ihn, weil der Canvas-Export im Browser entsteht. Regeln:
 * `docs/CLAUDE-ki-vo.md`.
 */

const NEWSCODES = 'http://cv.iptc.org/newscodes/digitalsourcetype';

/** IPTC NewsCodes: ganz vom Modell gemalt / ein Werk, in dem solche Bilder stecken. */
export const AI_SOURCE_TYPES = {
  trainedAlgorithmicMedia: {
    uri: `${NEWSCODES}/trainedAlgorithmicMedia`,
    credit: 'KI-Generiert mit dem Grünerator',
  },
  compositeWithTrainedAlgorithmicMedia: {
    uri: `${NEWSCODES}/compositeWithTrainedAlgorithmicMedia`,
    credit: 'Enthält KI-generierte Bilder, erstellt mit dem Grünerator',
  },
} as const;

export type AiSourceType = keyof typeof AI_SOURCE_TYPES;

/**
 * Ein XMP-Paket ohne Zeitstempel — der Puffer soll für dieselbe Eingabe
 * reproduzierbar sein, damit Caches und Tests nicht bei jedem Lauf abweichen.
 */
export function aiMarkerXmp(sourceType: AiSourceType): string {
  const { uri, credit } = AI_SOURCE_TYPES[sourceType];
  return [
    '<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>',
    '<x:xmpmeta xmlns:x="adobe:ns:meta/">',
    '<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">',
    '<rdf:Description rdf:about=""',
    ' xmlns:Iptc4xmpExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/"',
    ' xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/"',
    ' xmlns:dc="http://purl.org/dc/elements/1.1/"',
    ` Iptc4xmpExt:DigitalSourceType="${uri}"`,
    ` photoshop:Credit="${credit}">`,
    `<dc:rights><rdf:Alt><rdf:li xml:lang="x-default">${credit}</rdf:li></rdf:Alt></dc:rights>`,
    '</rdf:Description>',
    '</rdf:RDF>',
    '</x:xmpmeta>',
    '<?xpacket end="w"?>',
  ].join('');
}

const PNG_SIGNATURE = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
const PNG_XMP_KEYWORD = ascii('XML:com.adobe.xmp\0');
const JPEG_XMP_NAMESPACE = ascii('http://ns.adobe.com/xap/1.0/\0');

function ascii(text: string): Uint8Array {
  return Uint8Array.from(text, (c) => c.charCodeAt(0));
}

function view(bytes: Uint8Array): DataView {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

function startsWith(bytes: Uint8Array, prefix: Uint8Array, offset = 0): boolean {
  return bytes.length >= offset + prefix.length && prefix.every((b, i) => bytes[offset + i] === b);
}

function fourCc(bytes: Uint8Array, offset: number): string {
  return String.fromCharCode(...bytes.subarray(offset, offset + 4));
}

function concat(parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

/** CRC-32 wie in der PNG-Spezifikation; gerechnet wird nur über den eigenen Chunk (~1 KB). */
function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** iTXt-Chunk mit dem XMP-Paket direkt hinter IHDR; ein vorhandenes XMP wird ersetzt. */
function injectPng(png: Uint8Array, xmp: Uint8Array): Uint8Array<ArrayBuffer> | null {
  if (!startsWith(png, PNG_SIGNATURE)) return null;
  // keyword \0, compression flag 0, method 0, language "" \0, translated keyword "" \0, text
  const typeAndData = concat([ascii('iTXt'), PNG_XMP_KEYWORD, new Uint8Array(4), xmp]);
  const itxt = new Uint8Array(typeAndData.length + 8);
  view(itxt).setUint32(0, typeAndData.length - 4);
  itxt.set(typeAndData, 4);
  view(itxt).setUint32(itxt.length - 4, crc32(typeAndData));

  const parts: Uint8Array[] = [PNG_SIGNATURE];
  let offset = 8;
  let inserted = false;
  while (offset + 12 <= png.length) {
    const end = offset + 12 + view(png).getUint32(offset);
    if (end > png.length) return null;
    const type = fourCc(png, offset + 4);
    if (type !== 'iTXt' || !startsWith(png, PNG_XMP_KEYWORD, offset + 8)) {
      parts.push(png.subarray(offset, end));
    }
    if (type === 'IHDR' && !inserted) {
      parts.push(itxt);
      inserted = true;
    }
    offset = end;
    if (type === 'IEND') break;
  }
  return inserted ? concat(parts) : null;
}

/** APP1-Segment mit dem XMP-Paket hinter SOI und APP0; ein vorhandenes XMP wird ersetzt. */
function injectJpeg(jpeg: Uint8Array, xmp: Uint8Array): Uint8Array<ArrayBuffer> | null {
  if (jpeg.length < 4 || jpeg[0] !== 0xff || jpeg[1] !== 0xd8) return null;
  const app1 = concat([Uint8Array.of(0xff, 0xe1, 0, 0), JPEG_XMP_NAMESPACE, xmp]);
  view(app1).setUint16(2, app1.length - 2);

  const parts: Uint8Array[] = [jpeg.subarray(0, 2)];
  let offset = 2;
  let inserted = false;
  // Nur die Marker-Segmente vor dem Bilddatenstrom (SOS) werden gelesen; ab dort bleibt alles, wie es ist.
  while (offset + 4 <= jpeg.length && jpeg[offset] === 0xff) {
    const marker = jpeg[offset + 1];
    if (marker === 0xda) break;
    const end = offset + 2 + view(jpeg).getUint16(offset + 2);
    if (end > jpeg.length) return null;
    const isXmp = marker === 0xe1 && startsWith(jpeg, JPEG_XMP_NAMESPACE, offset + 4);
    if (!inserted && marker !== 0xe0) {
      parts.push(app1);
      inserted = true;
    }
    if (!isXmp) parts.push(jpeg.subarray(offset, end));
    offset = end;
  }
  if (!inserted) parts.push(app1);
  parts.push(jpeg.subarray(offset));
  return concat(parts);
}

const VP8X_ALPHA = 0x10;
const VP8X_XMP = 0x04;

function riffChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(8 + data.length + (data.length % 2));
  out.set(ascii(type));
  view(out).setUint32(4, data.length, true);
  out.set(data, 8);
  return out;
}

/** Der VP8X-Kopf für eine einfache WebP-Datei: nur in der erweiterten Form darf XMP stehen. */
function vp8xFor(type: string, data: Uint8Array): Uint8Array | null {
  let width: number;
  let height: number;
  let flags = VP8X_XMP;
  if (type === 'VP8 ' && data.length >= 10) {
    width = view(data).getUint16(6, true) & 0x3fff;
    height = view(data).getUint16(8, true) & 0x3fff;
  } else if (type === 'VP8L' && data.length >= 5) {
    const bits = view(data).getUint32(1, true);
    width = (bits & 0x3fff) + 1;
    height = ((bits >>> 14) & 0x3fff) + 1;
    if ((bits >>> 28) & 1) flags |= VP8X_ALPHA;
  } else return null;
  const head = new Uint8Array(12);
  view(head).setUint32(0, flags, true);
  // Beide Maße als 24 Bit little-endian, um eins verringert; das vierte Byte überschreibt der nächste Wert.
  view(head).setUint32(4, width - 1, true);
  view(head).setUint32(7, height - 1, true);
  return riffChunk('VP8X', head.subarray(0, 10));
}

/** `XMP `-Chunk am Dateiende, wie die Spezifikation ihn verlangt; ein vorhandener wird ersetzt. */
function injectWebp(webp: Uint8Array, xmp: Uint8Array): Uint8Array<ArrayBuffer> | null {
  if (webp.length < 20 || fourCc(webp, 0) !== 'RIFF' || fourCc(webp, 8) !== 'WEBP') return null;
  const chunks: Uint8Array[] = [];
  let offset = 12;
  while (offset + 8 <= webp.length) {
    const type = fourCc(webp, offset);
    const size = view(webp).getUint32(offset + 4, true);
    if (offset + 8 + size > webp.length) return null;
    const data = webp.subarray(offset + 8, offset + 8 + size);
    if (chunks.length === 0) {
      if (type === 'VP8X') {
        const head = data.slice();
        head[0] = (head[0] ?? 0) | VP8X_XMP;
        chunks.push(riffChunk('VP8X', head));
      } else {
        const head = vp8xFor(type, data);
        if (!head) return null;
        chunks.push(head, riffChunk(type, data));
      }
    } else if (type !== 'XMP ') chunks.push(riffChunk(type, data));
    offset += 8 + size + (size % 2);
  }
  if (chunks.length === 0) return null;
  const out = concat([ascii('RIFF\0\0\0\0WEBP'), ...chunks, riffChunk('XMP ', xmp)]);
  view(out).setUint32(4, out.length - 8, true);
  return out;
}

/**
 * Das Bild mit eingesetztem Marker, die Bilddaten bitgleich — oder `null`, wenn
 * es kein (heiles) PNG, JPEG oder WebP ist.
 */
export function injectAiMarker(
  image: Uint8Array,
  sourceType: AiSourceType
): Uint8Array<ArrayBuffer> | null {
  const xmp = new TextEncoder().encode(aiMarkerXmp(sourceType));
  return injectPng(image, xmp) ?? injectJpeg(image, xmp) ?? injectWebp(image, xmp);
}

/**
 * Nennt das Bild `trainedAlgorithmicMedia`, allein oder als Teil eines Werks?
 * Sucht die Vokabel in den Bytes: XMP liegt in allen drei Formaten unkomprimiert,
 * und so zählt auch, was andere Programme geschrieben haben.
 */
export function hasAiMarker(image: Uint8Array): boolean {
  return /digitalsourcetype\/(?:compositeWithT|t)rainedAlgorithmicMedia/.test(
    new TextDecoder('latin1').decode(image)
  );
}
