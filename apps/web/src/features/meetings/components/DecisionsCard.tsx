import { type Meeting } from '@gruenerator/contracts';
import { WidgetCard, WidgetNote } from '@gruenerator/ui';
import { PiSealCheck } from 'react-icons/pi';

export function DecisionsCard({ meeting }: { meeting: Meeting }) {
  const { decisions } = meeting.analysis;
  return (
    <WidgetCard icon={PiSealCheck} title="Beschlüsse">
      {decisions.length === 0 ? (
        <WidgetNote>Keine Beschlüsse erkannt.</WidgetNote>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {decisions.map(({ id, text }) => (
            <li key={id} className="text-base leading-normal break-words">
              {text}
            </li>
          ))}
        </ul>
      )}
    </WidgetCard>
  );
}
