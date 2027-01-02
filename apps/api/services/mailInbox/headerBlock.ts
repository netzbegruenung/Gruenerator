/** A header block larger than this is not read at all: a cut one could hide a second From. */
const MAX_HEADER_BYTES = 1024 * 1024;

/**
 * The bytes before the first empty line. Lines end only at CRLF or LF: a bare CR or NUL
 * ends nothing, otherwise a value could fake a header line or end the block.
 */
export function headerBlock(raw: Buffer): Buffer {
  let start = 0;
  while (start < raw.length && start <= MAX_HEADER_BYTES) {
    const newline = raw.indexOf(0x0a, start);
    if (newline === -1) {
      start = raw.length;
    } else if (newline === start || (newline === start + 1 && raw[start] === 0x0d)) {
      break;
    } else {
      start = newline + 1;
    }
  }
  return start > MAX_HEADER_BYTES ? Buffer.alloc(0) : raw.subarray(0, start);
}

export interface HeaderField {
  /** Lowercased. */
  name: string;
  /** What follows the colon, unfolded, not decoded. */
  value: string;
}

/**
 * Fields of the header block of `text`, in order. `malformed`: a line is neither a field
 * nor a fold of one. Other parsers may still read a field there.
 */
export function headerFields(text: string): { fields: HeaderField[]; malformed: boolean } {
  const fields: HeaderField[] = [];
  let malformed = false;
  let current: HeaderField | null = null;
  for (const line of text.split(/\r?\n/)) {
    if (line === '') break;
    if (line.startsWith(' ') || line.startsWith('\t')) {
      if (current) current.value += line;
      else malformed = true;
      continue;
    }
    const match = /^([!-9;-~]+)[ \t]*:/.exec(line);
    current = match ? { name: match[1].toLowerCase(), value: line.slice(match[0].length) } : null;
    if (current) fields.push(current);
    else malformed = true;
  }
  return { fields, malformed };
}
