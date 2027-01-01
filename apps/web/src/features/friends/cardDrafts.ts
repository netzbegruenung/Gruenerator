import { type BriefingCardId } from '@/features/monitor/briefing/BriefingCard';

const join = (items: readonly string[], conjunction: string) =>
  items.length < 2
    ? items.join('')
    : `${items.slice(0, -1).join(', ')} ${conjunction} ${items[items.length - 1]}`;

/** Der Entwurf, mit dem eine offene Karte in den Chat führt: höchstens drei ihrer Einträge. */
export function cardDraft(card: BriefingCardId, items: readonly string[]): string {
  const first = items.slice(0, 3);
  if (card === 'keywords' || card === 'trends') {
    return `Mach mir einen Vorschlag für einen Post zu ${join(first, 'oder')}.`;
  }
  if (card === 'themen') {
    return `Was steckt hinter den Meldungen zu ${join(first, 'und')} von heute?`;
  }
  const quoted = join(
    first.map((title) => `„${title}“`),
    'und'
  );
  return `Was steckt hinter ${first.length > 1 ? 'diesen Meldungen' : 'dieser Meldung'}: ${quoted}?`;
}
