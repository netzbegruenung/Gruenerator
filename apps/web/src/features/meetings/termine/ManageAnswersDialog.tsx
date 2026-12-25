import { type SchedulePollAnswer } from '@gruenerator/contracts';
import { Button, Dialog, DialogFrame, WidgetNote } from '@gruenerator/ui';

import { quietButton } from '../components/buttons';

export function ManageAnswersDialog({
  answers,
  onRemove,
  onClose,
}: {
  answers: SchedulePollAnswer[];
  onRemove: (answer: SchedulePollAnswer) => void;
  onClose: () => void;
}) {
  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogFrame title="Antworten verwalten" className="sm:max-w-lg">
        {answers.length === 0 ? (
          <WidgetNote>Noch keine Antworten.</WidgetNote>
        ) : (
          <ul className="m-0 list-none p-0">
            {answers.map((answer) => (
              <li key={answer.id} className="flex min-h-12 items-center gap-sm">
                <span className="min-w-0 flex-1 truncate">
                  {answer.name}
                  {answer.isGuest && ' (Gast)'}
                </span>
                <Button
                  variant="brand-ghost"
                  className={quietButton}
                  aria-label={`Antwort von ${answer.name} entfernen`}
                  onClick={() => onRemove(answer)}
                >
                  Entfernen
                </Button>
              </li>
            ))}
          </ul>
        )}
      </DialogFrame>
    </Dialog>
  );
}
