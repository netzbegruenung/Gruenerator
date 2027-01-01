/** Shared by both kinds of shared content: how long it stays, how lists are paged. */

export const RETENTION_DAYS = 90;

export function encodeCursor(createdKey: string, id: string): string {
  return Buffer.from(JSON.stringify([createdKey, id])).toString('base64url');
}

export function decodeCursor(cursor: string): { createdKey: string; id: string } | null {
  try {
    const parsed: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (
      Array.isArray(parsed) &&
      parsed.length === 2 &&
      typeof parsed[0] === 'string' &&
      typeof parsed[1] === 'string' &&
      !Number.isNaN(Date.parse(parsed[0])) &&
      /^[0-9a-f-]{36}$/i.test(parsed[1])
    ) {
      return { createdKey: parsed[0], id: parsed[1] };
    }
  } catch {
    // A broken cursor reads as none.
  }
  return null;
}
