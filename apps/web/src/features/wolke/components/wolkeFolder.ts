import { ApiError } from '@gruenerator/shared/api';
import { toast } from '@gruenerator/ui';
import {
  connectionErrorMessage,
  generateDisplayName,
  useLinkGroupShares,
  useRenameShareLink,
  useSetShareLinkMcpEnabled,
  useSetShareLinkWriteEnabled,
  useShareLinkStatus,
  type ConnectionErrorCode,
  type ShareLink,
} from '@gruenerator/wolke';

import { productText } from '../../../config/product';

export type WolkeAccess = 'read' | 'write';

export const ACCESS_LABEL: Record<WolkeAccess, string> = {
  read: 'Nur lesen',
  write: 'Lesen und ablegen',
};

export const ACCESS_HINT: Record<WolkeAccess, string> = {
  read: 'Findet Dateien und nutzt sie im Chat.',
  write: 'Legt Neues an, fragt vor Umbenennen und Verschieben, löscht und überschreibt nie.',
};

export const WRITE_LOCKED_HINT = 'Braucht einen Link mit „Bearbeiten erlauben“.';

/** Der Ordner ist gerade nicht lesbar; `fix` sagt, was die Person tun kann. */
export interface WolkeProblem {
  label: string;
  fix: 'renew' | 'password';
}

/**
 * `unknown` (Wolke antwortet nicht) ist kein Problem der Verbindung: daraus
 * „Link abgelaufen" zu machen, schickte Leute los, einen heilen Link zu ersetzen.
 */
function problemOf(code: ConnectionErrorCode | undefined): WolkeProblem | null {
  switch (code) {
    case 'invalid_link':
    case 'forbidden':
      return { label: 'Link abgelaufen', fix: 'renew' };
    case 'not_found':
      return { label: 'Ordner fehlt', fix: 'renew' };
    case 'file_drop':
    case 'file_share':
      return { label: 'Nicht lesbar', fix: 'renew' };
    case 'password_required':
      return { label: 'Passwort nötig', fix: 'password' };
    default:
      return null;
  }
}

const FALLBACK_ERROR = 'Das hat nicht geklappt. Versuch es bitte noch einmal.';

export function errorText(error: unknown): string {
  return error instanceof ApiError ? error.message : FALLBACK_ERROR;
}

export function projectCount(count: number): string {
  return `${count} ${count === 1 ? 'Projekt' : 'Projekten'}`;
}

/** Die ID des Drei-Punkte-Knopfs: dorthin kehrt der Fokus zurück, wenn der Auslöser weg ist. */
export const actionsButtonId = (linkId: string) => `wolke-actions-${linkId}`;

export type WolkeFolder = ReturnType<typeof useWolkeFolder>;

/** Zustand und Einstellungen einer Verbindung, gleich für Tabelle und Mobil-Ansicht. */
export function useWolkeFolder(link: ShareLink) {
  const status = useShareLinkStatus(link.id);
  const shares = useLinkGroupShares(link.id);
  const rename = useRenameShareLink();
  const setMcp = useSetShareLinkMcpEnabled();
  const setWrite = useSetShareLinkWriteEnabled();

  const onError = (error: unknown) => {
    toast.error(errorText(error));
  };
  const name = generateDisplayName(link);

  return {
    link,
    name,
    access: (link.write_enabled ? 'write' : 'read') as WolkeAccess,
    mcp: link.mcp_enabled === true,
    problem: problemOf(status.data?.success === false ? status.data.errorCode : undefined),
    // Nur ein klares Nein sperrt; ohne Auskunft entscheidet der Server beim Speichern.
    writeLocked: status.data?.canWrite === false,
    projects: (shares.data ?? []).map((share) => share.groupName),

    setAccess: (access: WolkeAccess) =>
      setWrite.mutate({ id: link.id, enabled: access === 'write' }, { onError }),
    setMcp: (enabled: boolean) => setMcp.mutate({ id: link.id, enabled }, { onError }),
    /** Leere und unveränderte Namen werden verworfen. */
    rename: (value: string) => {
      const label = value.trim();
      if (label && label !== name) rename.mutate({ id: link.id, label }, { onError });
    },
    check: async () => {
      const { data } = await status.refetch();
      if (data?.success) toast.success('Verbindung in Ordnung');
      else toast.error(data ? productText(connectionErrorMessage(data.errorCode)) : FALLBACK_ERROR);
    },
  };
}
