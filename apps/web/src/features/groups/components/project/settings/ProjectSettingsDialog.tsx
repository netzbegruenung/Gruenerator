import { type GroupEmailNotifications } from '@gruenerator/contracts';
import {
  DEFAULT_GROUP_EMAIL_NOTIFICATIONS,
  GROUP_EMAIL_NOTIFICATION_OPTIONS,
  useUpdateGroupInfo,
} from '@gruenerator/shared/groups';
import { Button, cn, Switch } from '@gruenerator/ui';
import { type ReactNode, useId } from 'react';

import {
  SettingsDialog,
  SettingsRow as Row,
} from '../../../../../components/common/SettingsDialog';
import { useSetGroupEmailNotifications } from '../../../hooks/useGroups';

export const PROJECT_SETTINGS_SECTIONS = [
  { id: 'benachrichtigungen', label: 'Benachrichtigungen', scope: 'me' },
  { id: 'allgemein', label: 'Allgemein', scope: 'all' },
  { id: 'zusammenarbeit', label: 'Zusammenarbeit', scope: 'all' },
  { id: 'zugang', label: 'Mitglieder und Zugang', scope: 'all' },
  { id: 'gefahr', label: 'Archivieren und Löschen', scope: 'all' },
] as const;
export type ProjectSettingsSection = (typeof PROJECT_SETTINGS_SECTIONS)[number]['id'];

export function isProjectSettingsSection(v: string | null): v is ProjectSettingsSection {
  return PROJECT_SETTINGS_SECTIONS.some((s) => s.id === v);
}

export interface ProjectCollabSettings {
  chats_shared_default: boolean;
  share_policy: 'members' | 'admins';
  share_write_default: boolean;
  austausch_enabled: boolean;
}

interface ProjectSettingsDialogProps {
  open: boolean;
  section: ProjectSettingsSection | null;
  onSection: (section: ProjectSettingsSection) => void;
  onOpenChange: (open: boolean) => void;
  groupId: string;
  isAdmin: boolean;
  isSystem: boolean;
  isArchived: boolean;
  emailLevel: GroupEmailNotifications | null | undefined;
  /** Die Person bekommt Projekt-E-Mails nur, wenn noch jemand im Projekt ist. */
  showEmail: boolean;
  collab: ProjectCollabSettings;
  /** Admin-Bereich „Allgemein": Landesverband, Rezepte, Farbe (fertige Bausteine). */
  general: ReactNode;
  onEdit: () => void;
  onInvite: (() => void) | null;
  onCopyLink: (() => void) | null;
  joinLinkCopied: boolean;
  onVisibility: (() => void) | null;
  isPublic: boolean;
  onArchive: (() => void) | null;
  onDelete: (() => void) | null;
  onLeave: (() => void) | null;
  onSuccessMessage?: (msg: string) => void;
  onErrorMessage?: (msg: string) => void;
}

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (v: T) => void;
  disabled?: boolean;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="flex overflow-hidden rounded-full border border-grey-200 dark:border-grey-700"
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          disabled={disabled}
          onClick={() => onChange(o.value)}
          className={cn(
            'cursor-pointer border-none px-2.5 py-1 font-[inherit] text-[13px] whitespace-nowrap',
            o.value === value
              ? 'bg-secondary-600 text-white'
              : 'bg-transparent text-foreground hover:bg-background-alt'
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function SwitchRow({
  title,
  description,
  checked,
  onChange,
  disabled,
}: {
  title: string;
  description?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <Row title={title} description={description} htmlFor={id}>
      <Switch id={id} checked={checked} onCheckedChange={onChange} disabled={disabled} />
    </Row>
  );
}

/**
 * Projekteinstellungen nach Geltung geordnet: oben, was nur mich betrifft,
 * darunter (für Admins), was für alle im Projekt gilt. Der Bereich steht in
 * `?einstellungen=`, damit ein Link direkt dorthin führt.
 */
export function ProjectSettingsDialog(p: ProjectSettingsDialogProps) {
  const setEmail = useSetGroupEmailNotifications(p.groupId);
  const updateInfo = useUpdateGroupInfo(p.groupId);
  const fail = (fallback: string) => (err: Error) => p.onErrorMessage?.(err.message || fallback);

  const sections = PROJECT_SETTINGS_SECTIONS.filter((s) => {
    if (s.id === 'benachrichtigungen') return p.showEmail;
    if (s.id === 'allgemein') return p.isAdmin;
    if (s.id === 'zusammenarbeit' || s.id === 'zugang') return p.isAdmin && !p.isSystem;
    if (s.id === 'gefahr') return !p.isSystem && (p.isAdmin || !!p.onLeave);
    return false;
  });
  // Ein Link auf einen Bereich, den es hier nicht gibt, landet im ersten vorhandenen.
  const active = sections.find((s) => s.id === p.section)?.id ?? sections[0]?.id;
  const email = p.emailLevel ?? DEFAULT_GROUP_EMAIL_NOTIFICATIONS;

  const collab = (body: Parameters<typeof updateInfo.mutate>[0]) =>
    updateInfo.mutate(body, { onError: fail('Die Einstellung konnte nicht gespeichert werden.') });

  let body: ReactNode = null;
  if (active === 'benachrichtigungen') {
    body = (
      <Row title="E-Mails aus diesem Projekt" description="In der App siehst du weiterhin alles.">
        <Segmented
          label="E-Mails aus diesem Projekt"
          value={email}
          options={GROUP_EMAIL_NOTIFICATION_OPTIONS.map((o) => ({
            value: o.value,
            label: o.label,
          }))}
          disabled={setEmail.isPending}
          onChange={(level) =>
            setEmail.mutate(level, { onError: fail('Benachrichtigungen nicht gespeichert.') })
          }
        />
      </Row>
    );
  } else if (active === 'allgemein') {
    body = (
      <>
        <Row title="Name, Beschreibung und Bild">
          <Button variant="outline" size="sm" className="rounded-full" onClick={p.onEdit}>
            Bearbeiten
          </Button>
        </Row>
        {p.general}
      </>
    );
  } else if (active === 'zusammenarbeit') {
    body = (
      <>
        <SwitchRow
          title="Neue Chats im Projekt teilen"
          description="Startwert des Schalters „Im Projekt teilen“ unter dem Composer."
          checked={p.collab.chats_shared_default}
          onChange={(v) => collab({ chatsSharedDefault: v })}
          disabled={updateInfo.isPending}
        />
        <Row title="Wer Inhalte teilen und Beiträge schreiben darf">
          <Segmented
            label="Wer teilen darf"
            value={p.collab.share_policy}
            options={[
              { value: 'members', label: 'Alle Mitglieder' },
              { value: 'admins', label: 'Nur Admins' },
            ]}
            disabled={updateInfo.isPending}
            onChange={(v) => collab({ sharePolicy: v })}
          />
        </Row>
        <SwitchRow
          title="Geteilte Docs bearbeiten"
          description="Startwert für neue Docs, Sheets, Präsentationen und Boards. Je Inhalt änderbar."
          checked={p.collab.share_write_default}
          onChange={(v) => collab({ shareWriteDefault: v })}
          disabled={updateInfo.isPending}
        />
        <SwitchRow
          title="Austausch"
          description="Beiträge und Notizen im Projekt. Aus: Bisheriges bleibt lesbar, Neues geht nicht."
          checked={p.collab.austausch_enabled}
          onChange={(v) => collab({ austauschEnabled: v })}
          disabled={updateInfo.isPending}
        />
      </>
    );
  } else if (active === 'zugang') {
    body = (
      <>
        {p.onInvite && (
          <Row title="Per E-Mail einladen">
            <Button variant="outline" size="sm" className="rounded-full" onClick={p.onInvite}>
              Einladen
            </Button>
          </Row>
        )}
        {p.onCopyLink && (
          <Row title="Einladungslink" description="Wer den Link hat, kann beitreten.">
            <Button variant="outline" size="sm" className="rounded-full" onClick={p.onCopyLink}>
              {p.joinLinkCopied ? 'Kopiert!' : 'Kopieren'}
            </Button>
          </Row>
        )}
        {p.onVisibility && (
          <Row
            title="Öffentlich sichtbar"
            description={p.isPublic ? 'Das Projekt ist öffentlich.' : 'Das Projekt ist privat.'}
          >
            <Button variant="outline" size="sm" className="rounded-full" onClick={p.onVisibility}>
              Verwalten
            </Button>
          </Row>
        )}
      </>
    );
  } else if (active === 'gefahr') {
    body = (
      <>
        {p.onArchive && (
          <Row
            title={p.isArchived ? 'Wiederherstellen' : 'Archivieren'}
            description="Archivierte Projekte bleiben lesbar, nehmen aber nichts Neues an."
          >
            <Button variant="outline" size="sm" className="rounded-full" onClick={p.onArchive}>
              {p.isArchived ? 'Wiederherstellen' : 'Archivieren'}
            </Button>
          </Row>
        )}
        {p.onLeave && (
          <Row title="Projekt verlassen">
            <Button
              variant="outline"
              size="sm"
              className="rounded-full text-red-700 dark:text-red-300"
              onClick={p.onLeave}
            >
              Verlassen
            </Button>
          </Row>
        )}
        {p.onDelete && (
          <Row title="Projekt löschen">
            <Button
              variant="outline"
              size="sm"
              className="rounded-full text-red-700 dark:text-red-300"
              onClick={p.onDelete}
            >
              Löschen
            </Button>
          </Row>
        )}
      </>
    );
  }

  const current = sections.find((s) => s.id === active);
  if (!active) return null;

  return (
    <SettingsDialog
      open={p.open}
      onOpenChange={p.onOpenChange}
      groups={[
        { label: 'Für mich', items: sections.filter((s) => s.scope === 'me') },
        { label: 'Für alle im Projekt', items: sections.filter((s) => s.scope === 'all') },
      ]}
      active={active}
      onSection={p.onSection}
      description={
        <span
          className={cn(
            'mt-1.5 mb-2 w-max rounded-full px-[9px] py-px text-xs font-bold',
            current?.scope === 'me'
              ? 'bg-primary-100 text-primary-800 dark:bg-primary-900 dark:text-primary-100'
              : 'border border-grey-200 text-muted-foreground dark:border-grey-700'
          )}
        >
          {current?.scope === 'me' ? 'Gilt nur für dich' : 'Gilt für alle im Projekt'}
        </span>
      }
    >
      {body}
    </SettingsDialog>
  );
}
