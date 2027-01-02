import { type ProjectSidebarCard } from '@gruenerator/contracts';
import { type IconType } from 'react-icons';
import {
  PiBookOpen,
  PiBrain,
  PiCalendarBlank,
  PiChatsCircle,
  PiChatText,
  PiClockCounterClockwise,
  PiCloud,
  PiFiles,
  PiKanban,
  PiLink,
  PiNotebook,
  PiPulse,
  PiSlidersHorizontal,
  PiSquaresFour,
  PiUsers,
} from 'react-icons/pi';

/** Symbole in der Auswahl „Widget hinzufügen“; die Widgets selbst tragen keine. */
export const WIDGET_ICONS: Record<ProjectSidebarCard, IconType> = {
  workplace: PiSquaresFour,
  aktivitaet: PiPulse,
  austausch: PiChatText,
  projektwissen: PiSlidersHorizontal,
  gedaechtnis: PiBrain,
  aufgaben: PiKanban,
  kalender: PiCalendarBlank,
  chats: PiChatsCircle,
  wiederkehrend: PiClockCounterClockwise,
  links: PiLink,
  mitglieder: PiUsers,
  cloud: PiCloud,
  anweisungen: PiSlidersHorizontal,
  inhalte: PiFiles,
  rezepte: PiNotebook,
  notebooks: PiBookOpen,
};
