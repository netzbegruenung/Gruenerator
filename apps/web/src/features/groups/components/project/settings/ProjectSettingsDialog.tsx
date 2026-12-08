import {
  type GroupEmailNotifications,
  type ProjectOverviewLayout,
  type ProjectView,
} from '@gruenerator/contracts';
import {
  DEFAULT_GROUP_EMAIL_NOTIFICATIONS,
  GROUP_EMAIL_NOTIFICATION_OPTIONS,
  useUpdateGroupInfo,
} from '@gruenerator/shared/groups';
import {
  Button,
  cn,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Switch,
} from '@gruenerator/ui';
import { type ReactNode, useId } from 'react';

import { useSetGroupEmailNotifications, useSetGroupViewPrefs } from '../../../hooks/useGroups';

import { PROJECT_TAB_LABELS } from '../projectView';

import { OverviewLayoutPreview } from './OverviewLayoutPreview';

export const PROJECT_SETTINGS_SECTIONS = [
  { id: 'benachrichtigungen', label: 'Benachrichtigungen', scope: 'me' },
  { id: 'ansicht', label: 'Ansicht', scope: 'me' },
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
  section: ProjectSettingsSection;
  onSection: (section: ProjectSettingsSection) => void;
  onOpenChange: (open: boolean) => void;
  groupId: string;
  isAdmin: boolean;
  isSystem: boolean;
  isArchived: boolean;
  emailLevel: GroupEmailNotifications | null | undefined;
  /** Die Person bekommt Projekt-E-Mails nur, wenn noch jemand im Projekt ist. */
  showEmail: boolean;
  startView: string | null | undefined;
  views: readonly ProjectView[];
  overviewLayout: ProjectOverviewLayout;
  /** Der Reiter „Chats“ ist an; null, wo es im Projekt keine Chats gibt. */
  showChatsTab: boolean | null;
  /** Öffnet den Reiter „Widgets“ (und schließt den Dialog). */
  onOpenWidgets: () => void;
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

function Row({
  title,
  description,
  children,
  htmlFor,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  htmlFor?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3.5 border-t border-grey-200 py-[11px] max-sm:flex-col max-sm:items-start dark:border-grey-700">
      <div className="min-w-0">
        {htmlFor ? (
          <label htmlFor={htmlFor} className="text-[15px] font-bold">
            {title}
          </label>
        ) : (
          <span className="text-[15px] font-bold">{title}</span>
        )}
        {description && (
          <p className="m-0 mt-0.5 text-[13.5px] text-muted-foreground">{description}</p>
        )}
      </div>
      <div className="flex shrink-0 flex-wrap justify-end gap-1">{children}</div>
    </div>
  );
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
  const startId = useId();
  const setEmail = useSetGroupEmailNotifications(p.groupId);
  const setPrefs = useSetGroupViewPrefs(p.groupId);
  const updateInfo = useUpdateGroupInfo(p.groupId);
  const fail = (fallback: string) => (err: Error) => p.onErrorMessage?.(err.message || fallback);

  const sections = PROJECT_SETTINGS_SECTIONS.filter((s) => {
    if (s.id === 'benachrichtigungen') return p.showEmail;
    if (s.id === 'allgemein') return p.isAdmin;
    if (s.id === 'zusammenarbeit' || s.id === 'zugang') return p.isAdmin && !p.isSystem;
    if (s.id === 'gefahr') return !p.isSystem && (p.isAdmin || !!p.onLeave);
    return true;
  });
  const active = sections.some((s) => s.id === p.section) ? p.section : 'ansicht';
  const current = sections.find((s) => s.id === active);
  const email = p.emailLevel ?? DEFAULT_GROUP_EMAIL_NOTIFICATIONS;
  const startView = (p.views as readonly string[]).includes(p.startView ?? '')
    ? (p.startView as ProjectView)
    : 'uebersicht';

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
  } else if (active === 'ansicht') {
    body = (
      <>
        <Row
          title="Übersicht"
          description="Wie die Startseite des Projekts aufgebaut ist."
        >
          <div className="flex items-center gap-3">
            <OverviewLayoutPreview layout={p.overviewLayout} />
            <Segmented
              label="Aufbau der Übersicht"
              value={p.overviewLayout}
              options={[
                { value: 'karten', label: 'Karten' },
                { value: 'zeitleiste', label: 'Zeitleiste' },
              ]}
              onChange={(overviewLayout) =>
                setPrefs.mutate(
                  { overviewLayout },
                  { onError: fail('Die Übersicht konnte nicht gespeichert werden.') }
                )
              }
            />
          </div>
        </Row>
        {p.showChatsTab !== null && (
          <SwitchRow
            title="Reiter „Chats“"
            description="Sonst findest du die Chats unter „Zuletzt“ neben „Im Projekt teilen“."
            checked={p.showChatsTab}
            onChange={(showChatsTab) =>
              setPrefs.mutate(
                { showChatsTab },
                { onError: fail('Die Einstellung konnte nicht gespeichert werden.') }
              )
            }
          />
        )}
        {p.views.length > 1 && (
          <Row
            title="Startreiter"
            description="Welcher Reiter beim Öffnen kommt."
            htmlFor={startId}
          >
            <select
              id={startId}
              value={startView}
              onChange={(e) => {
                const v = e.target.value as ProjectView;
                setPrefs.mutate(
                  { startView: v === 'uebersicht' ? null : v },
                  { onError: fail('Der Startreiter konnte nicht gespeichert werden.') }
                );
              }}
              className="h-9 rounded-[10px] border border-grey-200 bg-card px-2.5 text-sm text-foreground dark:border-grey-700"
            >
              {p.views.map((v) => (
                <option key={v} value={v}>
                  {PROJECT_TAB_LABELS[v]}
                </option>
              ))}
            </select>
          </Row>
        )}
        <Row
          title="Widgets"
          description="Reihenfolge und Auswahl legst du im Reiter „Widgets“ fest."
        >
          <Button variant="outline" size="sm" className="rounded-full" onClick={p.onOpenWidgets}>
            Öffnen
          </Button>
        </Row>
      </>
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

  const navButton = (s: (typeof sections)[number]) => (
    <button
      key={s.id}
      type="button"
      aria-current={s.id === active ? 'page' : undefined}
      onClick={() => p.onSection(s.id)}
      className={cn(
        'min-h-[38px] shrink-0 cursor-pointer rounded-[10px] border-none px-2.5 py-2 text-left font-[inherit] text-[14.5px]',
        s.id === active
          ? 'bg-card font-bold text-foreground shadow-[0_1px_3px_rgba(0,0,0,0.06)]'
          : 'bg-transparent text-foreground hover:bg-card/60'
      )}
    >
      {s.label}
    </button>
  );
  const mine = sections.filter((s) => s.scope === 'me');
  const all = sections.filter((s) => s.scope === 'all');

  return (
    <Dialog open={p.open} onOpenChange={p.onOpenChange}>
      <DialogContent className="max-h-[85dvh] overflow-hidden p-0 sm:max-w-3xl sm:rounded-[20px]">
        <div className="grid max-h-[85dvh] min-h-[480px] grid-cols-[220px_minmax(0,1fr)] max-sm:grid-cols-1">
          <nav
            aria-label="Bereiche"
            className="flex flex-col gap-0.5 bg-background-alt px-2.5 py-3.5 max-sm:flex-row max-sm:overflow-x-auto max-sm:p-2"
          >
            <span className="px-2.5 pt-2.5 pb-1 text-[12.5px] font-bold text-muted-foreground max-sm:hidden">
              Für mich
            </span>
            {mine.map(navButton)}
            {all.length > 0 && (
              <span className="px-2.5 pt-2.5 pb-1 text-[12.5px] font-bold text-muted-foreground max-sm:hidden">
                Für alle im Projekt
              </span>
            )}
            {all.map(navButton)}
          </nav>
          <div className="flex min-h-0 flex-col gap-1 overflow-y-auto px-[22px] py-[18px]">
            <DialogTitle className="m-0 text-xl font-semibold">{current?.label}</DialogTitle>
            <DialogDescription asChild>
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
            </DialogDescription>
            {body}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
