import { type GroupAudience } from '@gruenerator/contracts';

import { useUpdateGroupInfo } from './useGroups.js';

/** Für wen ein öffentliches Projekt sichtbar ist. */
export const PUBLIC_VISIBILITY_OPTIONS: readonly { value: GroupAudience; label: string }[] = [
  { value: 'all', label: 'Öffentlich für alle' },
  { value: 'de-DE', label: 'Öffentlich in Deutschland' },
  { value: 'de-AT', label: 'Öffentlich in Österreich' },
];

/** Ein Schalter, der für alle im Projekt gilt. */
export interface ProjectToggle {
  label: string;
  hint: string;
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}

export interface ProjectToggles {
  /** Startwert von „Im Projekt teilen" unter dem Composer. */
  chats: ProjectToggle;
  /** Startwert für geteilte Docs, Sheets, Präsentationen und Boards. */
  workplace: ProjectToggle;
  austausch: ProjectToggle;
}

interface ProjectTogglesInput {
  groupId: string;
  chatsShared: boolean;
  shareWrite: boolean;
  austausch: boolean;
  onErrorMessage: ((msg: string) => void) | undefined;
}

/** Die Schalter für Projekt-Admins; jeder speichert sofort. Wo sie stehen, entscheidet die Seite. */
export function useProjectToggles(p: ProjectTogglesInput): ProjectToggles {
  const { mutate, isPending, variables } = useUpdateGroupInfo(p.groupId);
  const save = (body: Parameters<typeof mutate>[0]) =>
    mutate(body, {
      onError: (err: Error) =>
        p.onErrorMessage?.(err.message || 'Die Einstellung konnte nicht gespeichert werden.'),
    });
  // Bis der neue Stand geladen ist, zeigt der Schalter schon den gewählten Wert.
  const saving = isPending ? variables : undefined;
  return {
    chats: {
      label: 'Neue Chats im Projekt teilen',
      hint: 'Vorwahl unter der Eingabe. Je Chat änderbar.',
      checked: saving?.chatsSharedDefault ?? p.chatsShared,
      disabled: isPending,
      onChange: (chatsSharedDefault) => save({ chatsSharedDefault }),
    },
    workplace: {
      label: 'Alle dürfen Geteiltes bearbeiten',
      hint: 'Vorwahl für neue Docs, Sheets, Präsentationen und Boards. Je Inhalt änderbar.',
      checked: saving?.shareWriteDefault ?? p.shareWrite,
      disabled: isPending,
      onChange: (shareWriteDefault) => save({ shareWriteDefault }),
    },
    austausch: {
      label: 'Austausch',
      hint: 'Aus: Bisheriges bleibt lesbar, Neues geht nicht.',
      checked: saving?.austauschEnabled ?? p.austausch,
      disabled: isPending,
      onChange: (austauschEnabled) => save({ austauschEnabled }),
    },
  };
}
