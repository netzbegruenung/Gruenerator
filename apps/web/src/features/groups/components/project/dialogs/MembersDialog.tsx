import { type GroupAudience, type GroupEmailNotifications } from '@gruenerator/contracts';
import {
  DEFAULT_GROUP_EMAIL_NOTIFICATIONS,
  GROUP_EMAIL_NOTIFICATION_OPTIONS,
  PUBLIC_VISIBILITY_OPTIONS,
  type ProjectToggle,
  useSetGroupVisibility,
  useUpdateGroupInfo,
} from '@gruenerator/shared/groups';
import {
  Button,
  Dialog,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from '@gruenerator/ui';

import { CURRENT_PRODUCT } from '../../../../../config/product';
import { useSetGroupEmailNotifications } from '../../../hooks/useGroups';
import GroupMembersList from '../../GroupMembersList';
import { PROJECT_CARD_ACTION } from '../../ProjectCardHeader';
import { useProject } from '../ProjectContext';
import { InviteMenu, type ProjectInvite } from '../ProjectHeader';
import { AdvancedSettings, SettingRow } from '../settings/SettingRow';

import { ProjectDialogFrame } from './ProjectDialogFrame';

const PRIVATE = 'private';

interface MembersDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  memberCount: number;
  createdBy: string | undefined;
  onlineUserIds: Set<string> | undefined;
  sharePolicy: 'members' | 'admins';
  isPublic: boolean;
  /** Land, für das ein öffentliches Projekt gilt; bleibt gespeichert, wenn es privat ist. */
  audience: GroupAudience;
  /** Schalter für alle, die nicht schon an einem Widget stehen; leer für Mitglieder. */
  toggles: ProjectToggle[];
  /** null: die Person darf niemanden einladen. */
  invite: ProjectInvite | null;
  /** E-Mails lohnen erst, wenn noch jemand im Projekt ist. */
  showEmails: boolean;
  emailLevel: GroupEmailNotifications | null | undefined;
  /** null: die Person kann nicht gehen (sie hat das Projekt angelegt). */
  onLeave: (() => void) | null;
}

/** Wer im Projekt ist, wer es findet und was Mitglieder dürfen. Speichert sofort. */
export function MembersDialog({
  open,
  onOpenChange,
  memberCount,
  createdBy,
  onlineUserIds,
  sharePolicy,
  isPublic,
  audience,
  toggles,
  invite,
  showEmails,
  emailLevel,
  onLeave,
}: MembersDialogProps) {
  const { groupId, isAdmin, currentUserId, onSuccessMessage, onErrorMessage } = useProject();
  const updateInfo = useUpdateGroupInfo(groupId);
  const setVisibility = useSetGroupVisibility(groupId);

  const changeVisibility = (value: string) => {
    const next = PUBLIC_VISIBILITY_OPTIONS.find((o) => o.value === value)?.value;
    setVisibility.mutate(
      { is_public: next !== undefined, audience: next ?? audience },
      {
        onSuccess: () =>
          onSuccessMessage?.(
            next ? 'Projekt ist jetzt öffentlich sichtbar.' : 'Projekt ist nicht mehr öffentlich.'
          ),
        onError: (err: Error) => onErrorMessage?.(err.message),
      }
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <ProjectDialogFrame
        title={`Mitglieder (${memberCount})`}
        actions={
          invite && (
            <InviteMenu invite={invite}>
              <button type="button" className={PROJECT_CARD_ACTION}>
                Einladen
              </button>
            </InviteMenu>
          )
        }
        className="sm:max-w-lg"
      >
        <GroupMembersList
          groupId={groupId}
          isActive={open}
          hideHeader
          isCurrentUserAdmin={isAdmin}
          currentUserId={currentUserId ?? undefined}
          createdBy={createdBy}
          onlineUserIds={onlineUserIds}
        />
        {isAdmin && (
          <AdvancedSettings
            active={[
              ...(sharePolicy === 'admins' ? ['Nur Admins teilen'] : []),
              ...PUBLIC_VISIBILITY_OPTIONS.filter((o) => isPublic && o.value === audience).map(
                (o) => o.label
              ),
              ...toggles.filter((t) => !t.checked).map((t) => `${t.label}: aus`),
            ]}
          >
            <SettingRow title="Teilen und Beiträge schreiben" stacked>
              {({ labelledby }) => (
                <Select
                  value={sharePolicy}
                  disabled={updateInfo.isPending}
                  onValueChange={(value) =>
                    updateInfo.mutate(
                      { sharePolicy: value === 'admins' ? 'admins' : 'members' },
                      {
                        onError: (err: Error) =>
                          onErrorMessage?.(
                            err.message || 'Die Einstellung konnte nicht gespeichert werden.'
                          ),
                      }
                    )
                  }
                >
                  <SelectTrigger aria-labelledby={labelledby}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="members">Alle Mitglieder</SelectItem>
                    <SelectItem value="admins">Nur Admins</SelectItem>
                  </SelectContent>
                </Select>
              )}
            </SettingRow>
            {CURRENT_PRODUCT.publicContent && (
              <SettingRow
                title="Sichtbarkeit"
                description="Bei öffentlichen Projekten können andere den Beitritt anfragen."
                stacked
              >
                {({ labelledby, describedby }) => (
                  <Select
                    value={isPublic ? audience : PRIVATE}
                    disabled={setVisibility.isPending}
                    onValueChange={changeVisibility}
                  >
                    <SelectTrigger aria-labelledby={labelledby} aria-describedby={describedby}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={PRIVATE}>Nur Mitglieder</SelectItem>
                      {PUBLIC_VISIBILITY_OPTIONS.map((o) => (
                        <SelectItem key={o.value} value={o.value}>
                          {o.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </SettingRow>
            )}
            {toggles.map((toggle) => (
              <SettingRow key={toggle.label} title={toggle.label} description={toggle.hint}>
                {({ labelledby, describedby }) => (
                  <Switch
                    aria-labelledby={labelledby}
                    aria-describedby={describedby}
                    checked={toggle.checked}
                    disabled={toggle.disabled}
                    onCheckedChange={toggle.onChange}
                  />
                )}
              </SettingRow>
            ))}
          </AdvancedSettings>
        )}
        {(showEmails || onLeave) && (
          <div className="border-t border-grey-200 pt-1 dark:border-grey-700">
            {showEmails && <EmailSetting level={emailLevel} />}
            {onLeave && (
              <Button
                variant="ghost"
                className="-ml-3 text-red-700 dark:text-red-300"
                onClick={onLeave}
              >
                Projekt verlassen
              </Button>
            )}
          </div>
        )}
      </ProjectDialogFrame>
    </Dialog>
  );
}

/** Welche E-Mails die Person aus diesem Projekt bekommt; gilt nur für sie. */
function EmailSetting({ level }: { level: GroupEmailNotifications | null | undefined }) {
  const { groupId, onErrorMessage } = useProject();
  const setEmail = useSetGroupEmailNotifications(groupId);
  return (
    <SettingRow
      title="E-Mails aus dem Projekt"
      description="Gilt nur für dich. In der Glocke siehst du weiterhin alles."
      stacked
    >
      {({ labelledby, describedby }) => (
        <Select
          value={level ?? DEFAULT_GROUP_EMAIL_NOTIFICATIONS}
          disabled={setEmail.isPending}
          onValueChange={(value) => {
            const next = GROUP_EMAIL_NOTIFICATION_OPTIONS.find((o) => o.value === value)?.value;
            if (!next) return;
            setEmail.mutate(next, {
              onError: (err: Error) =>
                onErrorMessage?.(err.message || 'Benachrichtigungen nicht gespeichert.'),
            });
          }}
        >
          <SelectTrigger aria-labelledby={labelledby} aria-describedby={describedby}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {GROUP_EMAIL_NOTIFICATION_OPTIONS.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </SettingRow>
  );
}
