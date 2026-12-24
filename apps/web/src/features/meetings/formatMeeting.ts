/** „Di., 22. Dez.“, with the year once it is another one. */
export function formatDay(iso: string): string {
  const at = new Date(iso);
  return at.toLocaleDateString('de-DE', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(at.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }),
  });
}

/** „1 Std. 32 Min.“ */
export function formatDuration(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60));
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours > 0 && `${hours} Std.`, (rest > 0 || hours === 0) && `${rest} Min.`]
    .filter(Boolean)
    .join(' ');
}

/** „1:05“, „1:02:03“ */
export function formatPosition(seconds: number): string {
  const total = Math.floor(seconds);
  const two = (n: number) => String(n).padStart(2, '0');
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  return `${hours > 0 ? `${hours}:${two(minutes)}` : minutes}:${two(total % 60)}`;
}
