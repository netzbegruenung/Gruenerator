import type { ReactNode } from 'react';

import { cn } from '@/utils/cn';

export interface ChatInnerProps {
  /** TRIAL: fill the parent instead of the 720 px chat column (Arbeiten hero). */
  wide?: boolean;
  /** 'pill' (default): one slim row. 'card': text field above its toolbar, the
   * two-line composer of the chat page (phones, where the row gets cramped). */
  variant?: 'card' | 'pill';
  /**
   * Projekt-Übersicht: der neue Chat entsteht in diesem Projekt (`pendingGroup`).
   * Fehlt = Start-Composer ohne Projekt.
   */
  projectId?: string;
  /** Der Chat wird mit dem Team geteilt (nur mit `projectId`). */
  teamShared?: boolean;
  /** Startfläche: weitere Schalter rechts neben der Projektwahl (z. B. „Temporärer Chat“). */
  besideProjectPicker?: ReactNode;
  /**
   * A second view of a composer that is already on the page (docked on phones):
   * it leaves thread and context alone.
   */
  copy?: boolean;
  /** Fires when the real composer is usable. */
  onReady?: () => void;
}

/** The box around the composer, the same for the shell and the real one. */
export const chatInnerClass = ({ projectId, wide }: Pick<ChatInnerProps, 'projectId' | 'wide'>) =>
  cn(
    // Auf der Projektseite bündig mit Kopf, Tabs und Chat-Liste, auf der Startseite zentriert.
    // Auf der Projektseite schließt der Composer bündig mit der Spalte ab:
    // ohne den Fußabstand und den seitlichen Rand des Chat-Bildschirms.
    projectId
      ? 'w-full shrink-0 [&>div]:pb-0! [&_form.composer-root]:mx-0 [&_form.composer-root]:max-w-none'
      : wide
        ? 'w-full shrink-0 [&_form.composer-root]:max-w-none'
        : 'w-full shrink-0 mx-auto max-w-[720px]',
    // Neue Features und Projektwahl sitzen direkt unter dem Composer: ohne dessen Fußabstand.
    '[&>div]:px-0 [&>div]:pb-0!',
    // The hero shows the mode-toggle link instead of the disclaimer.
    '[&>div>p.text-center]:hidden'
  );

/**
 * „Neu:" and the project picker under the composer. The height is fixed because both
 * arrive late (the project list is a request): the centred hero must not move for them.
 */
export const COMPOSER_EXTRAS_ROW =
  'mt-1 flex min-h-11 items-center justify-between gap-2 sm:min-h-9';
