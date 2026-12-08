import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@gruenerator/ui';
import { useState } from 'react';
import { PiPlus } from 'react-icons/pi';
import { useNavigate } from 'react-router-dom';

import { useAuthStore } from '../../../../stores/authStore';
import { NEW_IN_PROJECT, type NewInProjectKind, createInProject } from '../../createInProject';

interface ProjectNewButtonProps {
  groupId: string;
  /** Was sich hier anlegen lässt. */
  kinds: readonly NewInProjectKind[];
  onError: (message: string) => void;
}

/**
 * „Neu“ der Reiter Projektoffice und Projektstudio: legt den Inhalt direkt im
 * Projekt an (geteilt, Mitglieder bearbeiten mit) und öffnet ihn.
 */
export function ProjectNewButton({ groupId, kinds, onError }: ProjectNewButtonProps) {
  const navigate = useNavigate();
  const locale = useAuthStore((s) => s.locale);
  const [creating, setCreating] = useState(false);
  const entries = NEW_IN_PROJECT.filter((n) => kinds.includes(n.kind));

  const create = async (kind: NewInProjectKind) => {
    setCreating(true);
    try {
      void navigate(await createInProject(kind, groupId, locale));
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Konnte nicht angelegt werden.');
    } finally {
      setCreating(false);
    }
  };

  const label = creating ? 'Wird angelegt …' : 'Neu';
  if (entries.length === 0) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="brand" disabled={creating}>
          <PiPlus aria-hidden />
          {label}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {entries.map(({ kind, label: text }) => (
          <DropdownMenuItem key={kind} onSelect={() => void create(kind)}>
            {text}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
