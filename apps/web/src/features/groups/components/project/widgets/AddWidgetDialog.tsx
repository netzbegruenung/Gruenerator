import { type ProjectSidebarCard } from '@gruenerator/contracts';
import {
  PROJECT_SIDEBAR_CARD_LABELS,
  PROJECT_WIDGET_DESCRIPTIONS,
} from '@gruenerator/shared/groups';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@gruenerator/ui';
import { PiPlus } from 'react-icons/pi';

import { WIDGET_ICONS } from './widgetIcons';

interface AddWidgetDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Was es gibt, aber nicht auf der Seite steht. */
  cards: readonly ProjectSidebarCard[];
  onAdd: (card: ProjectSidebarCard) => void;
}

/** Die Auswahl hinter „Hinzufügen" und den gestrichelten Flächen im Anpassen-Modus. */
export function AddWidgetDialog({ open, onOpenChange, cards, onAdd }: AddWidgetDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85dvh] flex-col gap-2 overflow-y-auto p-5 sm:max-w-[440px] sm:rounded-[28px]">
        <DialogTitle className="m-0 pr-10 text-xl font-semibold">Widget hinzufügen</DialogTitle>
        <DialogDescription className={cards.length > 0 ? 'sr-only' : 'm-0 text-base'}>
          {cards.length > 0
            ? 'Widgets, die noch nicht auf der Seite stehen.'
            : 'Alle Widgets sind schon auf der Seite.'}
        </DialogDescription>
        <ul className="m-0 flex list-none flex-col p-0">
          {cards.map((card) => {
            const Icon = WIDGET_ICONS[card];
            const name = PROJECT_SIDEBAR_CARD_LABELS[card];
            return (
              <li key={card}>
                <button
                  type="button"
                  aria-label={`${name} hinzufügen`}
                  onClick={() => onAdd(card)}
                  className="-mx-2 flex min-h-[72px] w-[calc(100%+1rem)] cursor-pointer items-center gap-3.5 rounded-[16px] border-none bg-transparent px-2 text-left font-[inherit] text-foreground hover:bg-background-alt"
                >
                  <span className="grid size-11 shrink-0 place-items-center rounded-[14px] bg-primary-50 text-primary-600 dark:bg-primary-900 dark:text-primary-100">
                    <Icon aria-hidden className="size-[22px]" />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="font-bold">{name}</span>
                    <span className="text-sm text-muted-foreground">
                      {PROJECT_WIDGET_DESCRIPTIONS[card]}
                    </span>
                  </span>
                  <span
                    aria-hidden
                    className="grid size-8 shrink-0 place-items-center rounded-full bg-primary-600 text-white"
                  >
                    <PiPlus className="size-4" />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
