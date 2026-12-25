export {
  formatMeetingDay as formatDay,
  formatMeetingDuration as formatDuration,
} from '@gruenerator/shared/utils';

/** „1:05“, „1:02:03“ */
export function formatPosition(seconds: number): string {
  const total = Math.floor(seconds);
  const two = (n: number) => String(n).padStart(2, '0');
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  return `${hours > 0 ? `${hours}:${two(minutes)}` : minutes}:${two(total % 60)}`;
}
