import { type ProjectSidebarCard } from '@gruenerator/contracts';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@gruenerator/ui';
import { PiDotsThreeVertical, PiEyeSlash, PiSlidersHorizontal } from 'react-icons/pi';

/** Namen der Widgets, wie sie im Kopf und im Reiter „Widgets“ stehen. */
export const PROJECT_SIDEBAR_CARD_LABELS: Record<ProjectSidebarCard, string> = {
  anweisungen: 'Anweisungen',
  gedaechtnis: 'Gedächtnis',
  wiederkehrend: 'Wiederkehrend',
  rezepte: 'Rezepte',
  notebooks: 'Notebooks',
  aufgaben: 'Aufgaben',
  inhalte: 'Inhalte',
  cloud: 'Cloud',
  links: 'Links',
  mitglieder: 'Mitglieder',
};

/** Widgets, die die KI im Projekt steuern: ausgeblendet wirken sie weiter. */
export const AI_CONTEXT_CARDS: ReadonlySet<ProjectSidebarCard> = new Set([
  'anweisungen',
  'gedaechtnis',
  'wiederkehrend',
  'rezepte',
  'notebooks',
]);

interface ProjectCardMenuProps {
  card: ProjectSidebarCard;
  onHide: (card: ProjectSidebarCard) => void;
  /** null: schon im Reiter „Widgets“. */
  onCustomize: (() => void) | null;
}

/** „⋮" am Kopf jedes Widgets: nur für mich ausblenden, oder alle anpassen. */
export function ProjectCardMenu({ card, onHide, onCustomize }: ProjectCardMenuProps) {
  const label = PROJECT_SIDEBAR_CARD_LABELS[card];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          className="rounded-full text-muted-foreground"
          aria-label={`${label}: Optionen`}
        >
          <PiDotsThreeVertical aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={() => onHide(card)}>
          <PiEyeSlash aria-hidden className="mr-xs size-4" />
          Für mich ausblenden
        </DropdownMenuItem>
        {onCustomize && (
          <DropdownMenuItem onClick={onCustomize}>
            <PiSlidersHorizontal aria-hidden className="mr-xs size-4" />
            Widgets anpassen
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
