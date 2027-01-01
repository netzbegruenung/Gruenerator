/** Fälligkeiten der Aufgaben im Projekt (Web: `ProjectBoardTasksCard`, App: `TaskRows`). */

/** So viele Aufgaben zeigt die Übersicht auf dem Handy; der Rest steht im Board. */
export const MOBILE_TASKS_SHOWN = 3;

const WEEKDAY = new Intl.DateTimeFormat('de-DE', { weekday: 'short' });

export function localDay(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Tage von `today` bis `day`, beide `YYYY-MM-DD`. */
function daysUntil(day: string, today: string): number {
  const toUtc = (d: string) => {
    const [y, m, dd] = d.split('-').map(Number);
    return Date.UTC(y ?? 0, (m ?? 1) - 1, dd ?? 1);
  };
  return Math.round((toUtc(day) - toUtc(today)) / 86_400_000);
}

/** Kurze Fälligkeit („heute“, „Fr“, „12.1.“); `late` nur für Verpasstes. */
export function dueLabel(due: string, today: string): { text: string; late: boolean } {
  const diff = daysUntil(due, today);
  if (diff < -1) return { text: 'überfällig', late: true };
  if (diff === -1) return { text: 'gestern', late: true };
  if (diff === 0) return { text: 'heute', late: false };
  if (diff === 1) return { text: 'morgen', late: false };
  const [y, m, d] = due.split('-').map(Number);
  const date = new Date(y ?? 0, (m ?? 1) - 1, d ?? 1);
  if (diff < 7) return { text: WEEKDAY.format(date).replace('.', ''), late: false };
  return { text: `${date.getDate()}.${date.getMonth() + 1}.`, late: false };
}
