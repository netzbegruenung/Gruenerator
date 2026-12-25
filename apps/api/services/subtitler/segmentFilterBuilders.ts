/**
 * Segment Filter Builders
 *
 * FFmpeg filter_complex builders for segment trimming and concatenation.
 */

export interface Segment {
  start: number;
  end: number;
  clipId?: string;
}

export interface FilterComplexResult {
  filterComplex: string;
  outputStreams: string[];
  clipInputMap?: Record<string, number>;
}

/**
 * Build FFmpeg filter_complex for single-clip segment trim and concat
 */
export function buildSegmentFilterComplex(segments: Segment[]): FilterComplexResult {
  const videoFilters: string[] = [];
  const audioFilters: string[] = [];

  segments.forEach((segment, index) => {
    const vLabel = `v${index}`;
    const aLabel = `a${index}`;

    videoFilters.push(
      `[0:v]trim=start=${segment.start}:end=${segment.end},setpts=PTS-STARTPTS[${vLabel}]`
    );

    audioFilters.push(
      `[0:a]atrim=start=${segment.start}:end=${segment.end},asetpts=PTS-STARTPTS[${aLabel}]`
    );
  });

  const concatInputs = segments.map((_, i) => `[v${i}][a${i}]`).join('');
  const concatFilter = `${concatInputs}concat=n=${segments.length}:v=1:a=1[outv][outa]`;

  const filterComplex = [...videoFilters, ...audioFilters, concatFilter].join(';');

  return {
    filterComplex,
    outputStreams: ['[outv]', '[outa]'],
  };
}

/**
 * Build FFmpeg filter_complex for video-only segments (no audio)
 */
export function buildVideoOnlyFilterComplex(segments: Segment[]): FilterComplexResult {
  const videoFilters: string[] = [];

  segments.forEach((segment, index) => {
    const vLabel = `v${index}`;
    videoFilters.push(
      `[0:v]trim=start=${segment.start}:end=${segment.end},setpts=PTS-STARTPTS[${vLabel}]`
    );
  });

  const concatInputs = segments.map((_, i) => `[v${i}]`).join('');
  const concatFilter = `${concatInputs}concat=n=${segments.length}:v=1:a=0[outv]`;

  const filterComplex = [...videoFilters, concatFilter].join(';');

  return {
    filterComplex,
    outputStreams: ['[outv]'],
  };
}

/**
 * Calculate total duration of all segments
 */
export function calculateTotalDuration(segments: Segment[]): number {
  return segments.reduce((total, seg) => total + (seg.end - seg.start), 0);
}
