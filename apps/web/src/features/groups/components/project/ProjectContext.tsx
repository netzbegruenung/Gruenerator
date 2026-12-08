import { createContext, useContext } from 'react';

import { type ShareActions } from '../shareActions';

/**
 * Was auf der Projektseite feststeht, solange man darauf ist: wer man ist,
 * was man darf und wohin Meldungen gehen. Was sich beim Benutzen ändert
 * (Reiter, Lesestand), bleibt bewusst draußen und läuft als Props — sonst
 * rendert jeder Klick die ganze Seite neu.
 */
export interface ProjectContextValue {
  groupId: string;
  isAdmin: boolean;
  isMember: boolean;
  /** System-Projekt „Grünerator": alle sind Mitglied, keine Team-Funktionen. */
  isSystem: boolean;
  isArchived: boolean;
  /** Darf hier etwas teilen (nicht archiviert, im System-Projekt nur Admins). */
  canShare: boolean;
  currentUserId: string | null;
  currentUserName: string | null;
  /** Rolle ändern und entfernen; null: die Person verwaltet hier nichts. */
  shareActions: ShareActions | null;
  onUseTemplate: (id: string) => void;
  onSuccessMessage: ((msg: string) => void) | undefined;
  onErrorMessage: ((msg: string) => void) | undefined;
}

const ProjectContext = createContext<ProjectContextValue | null>(null);

export const ProjectProvider = ProjectContext.Provider;

export function useProject(): ProjectContextValue {
  const value = useContext(ProjectContext);
  if (!value) throw new Error('useProject() außerhalb von <ProjectProvider>');
  return value;
}
