/** WebVTT captions from timed text segments (seconds). Client counterpart of the server's parteitage/vtt.ts. */

export interface VttSegment {
  startTime: number;
  endTime: number;
  text: string;
}

function timestamp(seconds: number): string {
  const total = Math.max(0, Math.round(seconds * 1000));
  const ms = total % 1000;
  const s = Math.floor(total / 1000) % 60;
  const m = Math.floor(total / 60000) % 60;
  const h = Math.floor(total / 3600000);
  const p = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${p(h)}:${p(m)}:${p(s)}.${p(ms, 3)}`;
}

/** A cue text may neither contain `-->` nor a blank line; both would end the cue. */
function cueText(text: string): string {
  return text
    .split('-->')
    .join('→')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .join('\n');
}

/** Returns null when no segment has text, so callers render no track at all. */
export function segmentsToVtt(segments: readonly VttSegment[]): string | null {
  const cues = segments
    .map((s) => ({ start: s.startTime, end: s.endTime, text: cueText(s.text) }))
    .filter((c) => c.text !== '')
    .map((c) => {
      const end = Math.max(c.end, c.start + 0.1);
      return `${timestamp(c.start)} --> ${timestamp(end)}\n${c.text}`;
    });
  if (cues.length === 0) return null;
  return `WEBVTT\n\n${cues.join('\n\n')}\n`;
}
