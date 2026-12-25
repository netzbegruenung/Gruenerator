import { type SiteChatbotResponse } from '@gruenerator/contracts';

const HINT = 'text-sm text-grey-600 dark:text-grey-400';
const DAY_MS = 24 * 60 * 60 * 1000;
/** Ab so vielen Fragen bzw. Daumen in sieben Tagen gibt es Hinweise zur Quote. */
const MIN_QUESTIONS = 5;
const MIN_VOTES = 10;

interface Day {
  day: string;
  questions: number;
  unanswered: number;
}

const berlinDay = (date: Date) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(date);

const label = (day: string) =>
  new Intl.DateTimeFormat('de-DE', {
    weekday: 'short',
    day: 'numeric',
    month: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${day}T12:00:00Z`));

/** Die letzten sieben Tage, ältester zuerst; Tage ohne Zeile mit null Fragen. */
export function lastSevenDays(usage: SiteChatbotResponse['usage'], now: Date): Day[] {
  const byDay = new Map(usage.map((row) => [row.day, row]));
  return Array.from({ length: 7 }, (_, i) => {
    const day = berlinDay(new Date(now.getTime() - (6 - i) * DAY_MS));
    const row = byDay.get(day);
    return { day, questions: row?.questions ?? 0, unanswered: row?.unanswered ?? 0 };
  });
}

/** Was die Inhaber*in aus den Zählern tun kann; nur Zähler, nie Fragen. */
export function usageHints(data: SiteChatbotResponse, now: Date, enabled: boolean): string[] {
  const week = data.usage.reduce((sum, d) => sum + d.questions, 0);
  const open = data.usage.reduce((sum, d) => sum + d.unanswered, 0);
  const helpful = data.usage.reduce((sum, d) => sum + d.helpful, 0);
  const notHelpful = data.usage.reduce((sum, d) => sum + d.not_helpful, 0);
  const today = data.usage.find((d) => d.day === berlinDay(now))?.questions ?? 0;
  const hints: string[] = [];
  if (today >= data.limits.perBotPerDay) {
    hints.push('Heute ist das Tageslimit erreicht. Morgen antwortet der Chatbot wieder.');
  }
  if (week >= MIN_QUESTIONS && open * 10 >= week * 3) {
    hints.push(
      'Viele Fragen blieben ohne Antwort aus den Quellen. Ergänze ein Notebook oder lege feste Antworten an.'
    );
  }
  if (helpful + notHelpful >= MIN_VOTES && notHelpful * 2 > helpful + notHelpful) {
    hints.push(
      'Mehr als die Hälfte der Bewertungen war „nicht hilfreich“. Prüfe die Antworten mit „Ausprobieren“ und schärfe die Hinweise oder festen Antworten.'
    );
  }
  if (week === 0 && enabled) {
    hints.push('Noch keine Fragen in den letzten sieben Tagen. Teile den Link zum Chatbot.');
  }
  return hints;
}

/** Fragen der letzten sieben Tage als Balken, darunter Summen und Hinweise. */
export function ChatbotUsage({
  data,
  enabled,
  now = new Date(),
}: {
  data: SiteChatbotResponse;
  enabled: boolean;
  now?: Date;
}) {
  const days = lastSevenDays(data.usage, now);
  const max = Math.max(1, ...days.map((d) => d.questions));
  const week = days.reduce((sum, d) => sum + d.questions, 0);
  const open = days.reduce((sum, d) => sum + d.unanswered, 0);
  const helpful = data.usage.reduce((sum, d) => sum + d.helpful, 0);
  const notHelpful = data.usage.reduce((sum, d) => sum + d.not_helpful, 0);
  const today = days[6]?.questions ?? 0;
  const hints = usageHints(data, now, enabled);

  return (
    <section aria-labelledby="chatbot-usage-heading" className="grid gap-xs">
      <h3 id="chatbot-usage-heading" className="m-0 text-base font-semibold text-foreground">
        Nutzung
      </h3>
      <ul className="m-0 flex h-24 list-none items-end gap-xs p-0" aria-label="Fragen je Tag">
        {days.map((d) => (
          <li
            key={d.day}
            className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-xxs"
            title={`${label(d.day)}: ${d.questions} Fragen, ${d.unanswered} ohne Antwort`}
          >
            <span className="sr-only">
              {label(d.day)}: {d.questions} Fragen, davon {d.unanswered} ohne Antwort aus den
              Quellen
            </span>
            <span
              aria-hidden="true"
              className="w-full max-w-8 rounded-t bg-primary-600 dark:bg-primary-400"
              style={{ height: `${Math.max(d.questions > 0 ? 4 : 1, (d.questions / max) * 72)}px` }}
            />
            <span aria-hidden="true" className="text-xs text-grey-600 dark:text-grey-400">
              {label(d.day).split(',')[0]}
            </span>
          </li>
        ))}
      </ul>
      <p className={`${HINT} m-0`}>
        Heute {today} von {data.limits.perBotPerDay} Fragen · 7 Tage: {week} Fragen, {open} ohne
        Antwort aus den Quellen
        {helpful + notHelpful > 0 && ` · ${helpful} hilfreich, ${notHelpful} nicht hilfreich`}
      </p>
      {hints.map((hint) => (
        <p key={hint} className="m-0 text-sm font-semibold text-foreground">
          {hint}
        </p>
      ))}
    </section>
  );
}
