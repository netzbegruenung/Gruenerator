/**
 * Plain-file exports of Markdown: `.txt` and `.csv`, shared by the chat answer
 * menu and the document editor so both write the same file for the same text.
 *
 * Line-by-line scanning instead of multi-line regexes on purpose: the input is
 * model output or a user document, and CodeQL reports whitespace quantifiers
 * over such text as js/polynomial-redos (see `messageDocumentActions.ts`).
 */

const FENCE = '```';

/** `| a | b |` → `['a', 'b']`; null when the line is not a table row. */
function tableCells(line: string): string[] | null {
  const trimmed = line.trim();
  if (!trimmed.startsWith('|') || trimmed.length < 2) return null;
  const inner = trimmed.endsWith('|') ? trimmed.slice(1, -1) : trimmed.slice(1);
  const cells: string[] = [];
  let current = '';
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    // `\|` is a literal pipe inside a cell.
    if (ch === '\\' && inner[i + 1] === '|') {
      current += '|';
      i++;
    } else if (ch === '|') {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

/** `|---|:--:|` — the row between header and body. */
function isSeparatorRow(cells: readonly string[]): boolean {
  return cells.length > 0 && cells.every((c) => /^:?-{1,}:?$/.test(c.replace(/\s/g, '')));
}

/** Bold, italic, strike, code and links inside one line, as readable text. */
function stripInline(text: string): string {
  return (
    text
      // [Text](url) → Text (url); a source link `quelle:N` keeps only its text.
      .replace(/\[([^\]]*)\]\(([^)\s]*)\)/g, (_m, label: string, url: string) =>
        url && !url.startsWith('quelle:') && url !== label ? `${label} (${url})` : label
      )
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/__([^_]+)__/g, '$1')
      .replace(/\*([^*\s][^*]*)\*/g, '$1')
      .replace(/~~([^~]+)~~/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
  );
}

/**
 * Markdown as text a person would type: headings and paragraphs stay lines,
 * bullets become „•“, numbered items keep their number, tables become
 * tab-separated rows, code blocks keep their content. Nothing is truncated.
 */
export function markdownToPlainText(markdown: string): string {
  const out: string[] = [];
  let inFence = false;
  for (const rawLine of markdown.replace(/\r\n?/g, '\n').split('\n')) {
    if (rawLine.trimStart().startsWith(FENCE)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) {
      out.push(rawLine);
      continue;
    }
    const cells = tableCells(rawLine);
    if (cells) {
      if (!isSeparatorRow(cells)) out.push(cells.map(stripInline).join('\t'));
      continue;
    }
    let line = rawLine;
    const indentLength = line.length - line.trimStart().length;
    const indent = line.slice(0, indentLength);
    let body = line.slice(indentLength);
    let hashes = 0;
    while (hashes < 6 && body[hashes] === '#') hashes++;
    if (hashes > 0 && body[hashes] === ' ') body = body.slice(hashes + 1);
    else if (body.startsWith('> ')) body = body.slice(2);
    else if (body === '>') body = '';
    else if (/^[-*+] /.test(body)) body = `• ${body.slice(2)}`;
    else if (/^(-{3,}|\*{3,}|_{3,})$/.test(body)) body = '';
    line = indent + stripInline(body);
    out.push(line);
  }
  // At most one empty line in a row, none at the edges.
  const collapsed: string[] = [];
  for (const line of out) {
    if (line.trim() === '' && (collapsed.length === 0 || collapsed.at(-1) === '')) continue;
    collapsed.push(line.trim() === '' ? '' : line.trimEnd());
  }
  while (collapsed.at(-1) === '') collapsed.pop();
  return collapsed.join('\n') + '\n';
}

/**
 * Every Markdown pipe table in the text, as rows of cells (header first,
 * separator dropped). A table needs a separator row under its header — a
 * stray line starting with `|` is not one.
 */
export function markdownTables(markdown: string): string[][][] {
  const tables: string[][][] = [];
  let current: string[][] | null = null;
  let inFence = false;
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    if (line.trimStart().startsWith(FENCE)) inFence = !inFence;
    const cells = inFence ? null : tableCells(line);
    if (!cells) {
      if (current) tables.push(current);
      current = null;
      continue;
    }
    if (current) {
      if (!isSeparatorRow(cells)) current.push(cells.map(stripInline));
      continue;
    }
    const next = tableCells(lines[i + 1] ?? '');
    if (next && isSeparatorRow(next)) current = [cells.map(stripInline)];
  }
  if (current) tables.push(current);
  return tables;
}

/**
 * CSV the way German Excel opens it with a double click: `;` between fields
 * (a comma is the decimal separator there) and a UTF-8 BOM, without which
 * Excel reads umlauts as Windows-1252. LibreOffice and SheetJS read both.
 */
export function toCsv(rows: readonly (readonly string[])[]): string {
  const field = (value: string) =>
    /[";\r\n]/.test(value) || value !== value.trim() ? `"${value.replace(/"/g, '""')}"` : value;
  return `\uFEFF${rows.map((row) => row.map(field).join(';')).join('\r\n')}\r\n`;
}
