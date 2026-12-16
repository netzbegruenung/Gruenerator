/**
 * Percent (0–100) of a native file transfer.
 *
 * expo-file-system types `bytesSent`/`bytesWritten`/`totalBytes` as `number`,
 * but on iOS they arrive from Swift as `Int64`, which Hermes hands to JS as a
 * BigInt. `bigint / bigint * 100` then throws "Cannot convert 100 to BigInt"
 * on every progress event (GlitchTip #746). `Number()` accepts both.
 */
export function transferPercent(done: number | bigint, total: number | bigint): number | null {
  const totalNum = Number(total);
  if (!(totalNum > 0)) return null;
  return Math.min(100, (Number(done) / totalNum) * 100);
}
