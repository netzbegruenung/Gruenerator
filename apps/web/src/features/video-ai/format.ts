import { type VideoAiProjectDto } from '@gruenerator/contracts';

/** Seconds as `m:ss`. */
export const formatTime = (s: number) =>
  `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export const isPortrait = (project: VideoAiProjectDto) =>
  project.brief.format === '9:16' || project.brief.format === '4:5';
