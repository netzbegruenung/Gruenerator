/**
 * Die Einstellungen der Grünerator Friends (experimentell, Zugang je Friend):
 * je Friend ein Block. Solis Zeilen stehen hier (wofür und als wer die Person
 * postet, was er liest, wie er schreibt), Groalas in `AssistenzSettings`.
 *
 * Gespeichert wird jede Änderung sofort über `PUT /api/friends/:id/settings`
 * (nur die geänderten Felder); Texte beim Verlassen des Felds. Was leer bleibt,
 * nimmt der Server aus dem verknüpften Projekt, sonst aus den Rollen — woher
 * der Wert dann kommt, steht unter dem Feld. Admins des Projekts setzen dessen
 * Vorgaben über `PUT /api/friends/:id/project-defaults`.
 */
import { requestFriendVisitNow } from '@gruenerator/chat';
import {
  FRIEND_LANDESVERBAND_LABELS,
  type FriendLandesverband,
  type FriendPlatform,
  type FriendProjectDefaults,
  type FriendSettingsBody,
  type SocialFriendSettingsResponse,
} from '@gruenerator/contracts';
import { type FRIENDS } from '@gruenerator/shared/agents';
import { friendFallbacks, friendStatus, useFriendSettings } from '@gruenerator/shared/hooks';
import { Badge, Button, Input, PillGroup, Switch, toast } from '@gruenerator/ui';
import { useState } from 'react';

import SettingsRow, { SettingsRowLayout } from '../components/SettingsRow';
import SettingsSection from '../components/SettingsSection';
import AssistenzSettings from '../friends/AssistenzSettings';
import {
  CalendarRow,
  ConnectorSelect,
  FolderPicker,
  FriendSelect,
  HourSelect,
  ToneControl,
  withHint,
} from '../friends/friendControls';
import InstagramImportRow from '../friends/InstagramImportRow';
import { getSettingsEntry } from '../settingsCatalog';

const PLATFORMS: { value: FriendPlatform; label: string }[] = [
  { value: 'instagram', label: 'Instagram' },
  { value: 'facebook', label: 'Facebook' },
];

const LANDESVERBAND_OPTIONS = (
  Object.keys(FRIEND_LANDESVERBAND_LABELS) as FriendLandesverband[]
).map((code) => ({ value: code, label: FRIEND_LANDESVERBAND_LABELS[code] }));

/**
 * Ein Textfeld, das beim Verlassen speichert — nicht bei jedem Tastendruck.
 * Ein neuer gespeicherter Wert setzt den Entwurf über den `key` am Aufrufer zurück.
 */
function TextSetting({
  value,
  onSave,
  label,
  placeholder,
  maxLength,
  disabled,
}: {
  value: string | null;
  onSave: (next: string) => void;
  label: string;
  placeholder?: string;
  maxLength: number;
  disabled: boolean;
}) {
  const [draft, setDraft] = useState(value ?? '');
  return (
    <Input
      aria-label={label}
      className="h-8 w-64 max-w-full text-sm"
      value={draft}
      maxLength={maxLength}
      placeholder={placeholder}
      disabled={disabled}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (draft.trim() !== (value ?? '')) onSave(draft);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
      }}
    />
  );
}

function FriendSettingsBlock({ friend }: { friend: (typeof FRIENDS)[number] }) {
  const friendId = friend.id;
  const title = friend.title;
  const {
    settings: { data: settings, isError },
    save,
    saveDefaults,
  } = useFriendSettings(friendId, { onError: (message) => toast.error(message) });

  // Groalas Zeilen baut eine eigene Ansicht; die folgenden hier sind Solis.
  const social = settings && settings.friendId !== 'assistenz' ? settings : null;
  const assistenz = settings?.friendId === 'assistenz' ? settings : null;
  const project = social?.project ?? null;
  const set = (patch: FriendSettingsBody) => {
    // Erst nach dem Speichern: der Besuch kennt sonst die neue Einstellung nicht.
    if (friendId === 'assistenz' && (patch.proactive || patch.weekdays))
      void save.mutateAsync(patch).then(requestFriendVisitNow, () => {});
    else save.mutate(patch);
  };
  const description = isError
    ? 'Einstellungen konnten nicht geladen werden'
    : settings?.pausedReason === 'failures'
      ? 'Nach mehreren Fehlschlägen an einem Tag hat er sich selbst abgeschaltet.'
      : friend.description;

  return (
    <>
      <SettingsSection
        title={title}
        description={description}
        aside={settings ? <Badge variant="secondary">{friendStatus(settings)}</Badge> : null}
      >
        {social && (
          <FriendSettingsRows
            title={title}
            settings={social}
            set={set}
            saving={save.isPending || saveDefaults.isPending}
          />
        )}
        {assistenz && <AssistenzSettings settings={assistenz} set={set} />}
        {friendId === 'social' && <InstagramImportRow />}
      </SettingsSection>
      {project?.canEditDefaults && (
        <ProjectDefaultsForm
          key={JSON.stringify(project.defaults)}
          projectName={project.name}
          defaults={project.defaults}
          disabled={save.isPending || saveDefaults.isPending}
          onSave={(defaults) => saveDefaults.mutate({ projectId: project.id, ...defaults })}
        />
      )}
    </>
  );
}

function FriendSettingsRows({
  title,
  settings,
  set,
  saving,
}: {
  title: string;
  settings: SocialFriendSettingsResponse;
  set: (patch: FriendSettingsBody) => void;
  saving: boolean;
}) {
  const suggestions = settings.suggestions;
  const project = settings.project ?? null;
  const projectOptions = settings.projectOptions ?? [];
  const fallback = friendFallbacks(settings);
  const fallbackLv = fallback.landesverband;
  const fallbackLvSource =
    fallback.landesverbandFrom === 'project' ? 'Aus dem Projekt' : 'Aus deinen Rollen';
  const fallbackPostsFor = fallback.postsFor;
  const off = !settings.proactive;
  const postsForEntry = getSettingsEntry('friends.social.postet_fuer');
  const accountEntry = getSettingsEntry('friends.social.account');

  return (
    <>
      <SettingsRow id="friends.social.proaktiv">
        <Switch
          checked={settings.proactive}
          onCheckedChange={(checked) => set({ proactive: checked })}
          aria-label={`${title} meldet sich von selbst`}
        />
      </SettingsRow>

      <SettingsRow id="friends.social.uhrzeit">
        <HourSelect
          friendId="social"
          label="Uhrzeit"
          value={settings.runHour}
          disabled={off}
          onChange={(runHour) => set({ runHour })}
        />
      </SettingsRow>

      <SettingsRow id="friends.social.sharepic">
        <Switch
          checked={settings.sharepic}
          disabled={off}
          onCheckedChange={(checked) => set({ sharepic: checked })}
          aria-label="Sharepic-Entwurf mitschicken"
        />
      </SettingsRow>

      <SettingsRow id="friends.social.mail">
        <Switch
          checked={settings.email}
          disabled={off}
          onCheckedChange={(checked) => set({ email: checked })}
          aria-label="Nachricht auch per Mail"
        />
      </SettingsRow>

      <SettingsRow id="friends.social.projekt">
        <FriendSelect
          label="Projekt"
          value={project?.id ?? null}
          noneLabel={projectOptions.length === 0 ? 'Du bist in keinem Projekt' : 'Kein Projekt'}
          options={projectOptions.map((option) => ({ value: option.id, label: option.name }))}
          disabled={saving || (projectOptions.length === 0 && !project)}
          onChange={(next) => set({ projectId: next })}
        />
      </SettingsRow>

      <SettingsRowLayout
        id="friends.social.postet_fuer"
        title={postsForEntry.title}
        description={withHint(
          postsForEntry.description,
          !settings.postsFor && fallbackPostsFor
            ? `Leer: „${fallbackPostsFor}“ ${fallback.postsForFrom === 'project' ? 'aus dem Projekt' : 'aus deinen Rollen'}`
            : null
        )}
      >
        <div className="flex w-64 max-w-full flex-col gap-2">
          <TextSetting
            key={settings.postsFor ?? ''}
            label="Wofür postest du?"
            value={settings.postsFor}
            placeholder={fallbackPostsFor ?? 'z. B. Ortsverband Alfter'}
            maxLength={120}
            disabled={saving}
            onSave={(next) => set({ postsFor: next })}
          />
          {suggestions && suggestions.postsFor.length > 0 && (
            <PillGroup
              config={{
                key: 'postsFor',
                multiple: false,
                options: suggestions.postsFor.map((option) => ({ id: option, label: option })),
              }}
              value={settings.postsFor ?? ''}
              ariaLabel={postsForEntry.title}
              onChange={(next) => {
                if (next !== settings.postsFor) set({ postsFor: String(next) });
              }}
            />
          )}
        </div>
      </SettingsRowLayout>

      <SettingsRowLayout
        id="friends.social.account"
        title={accountEntry.title}
        description={withHint(
          accountEntry.description,
          !settings.account && fallback.account
            ? `Leer: „${fallback.account}“ aus dem Projekt`
            : null
        )}
      >
        <TextSetting
          key={settings.account ?? ''}
          label="Dein Account"
          value={settings.account}
          placeholder={fallback.account ?? '@gruene_hennef'}
          maxLength={60}
          disabled={saving}
          onSave={(next) => set({ account: next })}
        />
      </SettingsRowLayout>

      <SettingsRow id="friends.social.landesverband">
        <FriendSelect
          label="Landesverband"
          value={settings.landesverband}
          noneLabel={`${fallbackLvSource}: ${fallbackLv ? FRIEND_LANDESVERBAND_LABELS[fallbackLv] : 'keiner'}`}
          options={LANDESVERBAND_OPTIONS}
          onChange={(next) => set({ landesverband: next as FriendLandesverband | null })}
        />
      </SettingsRow>

      <SettingsRow id="friends.social.plattformen">
        <PillGroup
          config={{
            key: 'platforms',
            multiple: true,
            options: PLATFORMS.map((p) => ({ id: p.value, label: p.label })),
          }}
          value={settings.platforms}
          ariaLabel={getSettingsEntry('friends.social.plattformen').title}
          onChange={(next) => {
            // Mindestens eine Plattform: die letzte lässt sich nicht abwählen.
            if (Array.isArray(next) && next.length > 0)
              set({ platforms: next as FriendPlatform[] });
          }}
        />
      </SettingsRow>

      <SettingsRow id="friends.social.jahrestage">
        <Switch
          checked={settings.anniversaries}
          onCheckedChange={(checked) => set({ anniversaries: checked })}
          aria-label="An Jahrestage erinnern"
        />
      </SettingsRow>

      {settings.sources && <FriendSourceRows settings={settings} set={set} off={off} />}

      <SettingsRow id="friends.social.ton">
        <ToneControl value={settings.tone} label="Ton" onChange={(tone) => set({ tone })} />
      </SettingsRow>
    </>
  );
}

/** Eigene Inhalte: was die tägliche Nachricht lesen darf und welchen Konnektor der Chat nutzt. */
function FriendSourceRows({
  settings,
  set,
  off,
}: {
  settings: SocialFriendSettingsResponse;
  set: (patch: FriendSettingsBody) => void;
  off: boolean;
}) {
  return (
    <>
      <SettingsRow id="friends.social.boards">
        <Switch
          checked={settings.readBoards}
          disabled={off}
          onCheckedChange={(checked) => set({ readBoards: checked })}
          aria-label="Boards und Projekt lesen"
        />
      </SettingsRow>

      <SettingsRow id="friends.social.ordner">
        <FolderPicker
          settings={settings}
          set={set}
          ariaLabel={getSettingsEntry('friends.social.ordner').title}
        />
      </SettingsRow>

      <CalendarRow
        id="friends.social.kalender"
        settings={settings}
        set={set}
        off={off}
        ariaLabel="Kalender lesen"
      />

      <SettingsRow id="friends.social.konnektor">
        <ConnectorSelect settings={settings} set={set} label="Konnektor im Chat" />
      </SettingsRow>
    </>
  );
}

/**
 * Was das Projekt für alle vorgibt, die nichts Eigenes eintragen. Nur für
 * Admins des Projekts; gespeichert wird alles zusammen mit „Speichern".
 */
function ProjectDefaultsForm({
  projectName,
  defaults,
  disabled,
  onSave,
}: {
  projectName: string;
  defaults: FriendProjectDefaults;
  disabled: boolean;
  onSave: (next: FriendProjectDefaults) => void;
}) {
  const [draft, setDraft] = useState(defaults);
  const changed =
    (draft.postsFor ?? '').trim() !== (defaults.postsFor ?? '') ||
    (draft.account ?? '').trim() !== (defaults.account ?? '') ||
    draft.landesverband !== defaults.landesverband;
  return (
    <form
      aria-label={`Vorgaben für alle in ${projectName}`}
      onSubmit={(e) => {
        e.preventDefault();
        onSave(draft);
      }}
    >
      <SettingsSection
        title={`Vorgaben für das Projekt „${projectName}“`}
        description="Gilt für alle im Projekt, solange sie nichts Eigenes eintragen."
      >
        <SettingsRowLayout title="Wofür wird gepostet?">
          <Input
            aria-label={`Wofür in ${projectName} gepostet wird`}
            className="h-8 w-64 max-w-full text-sm"
            value={draft.postsFor ?? ''}
            maxLength={120}
            placeholder="z. B. Ratsfraktion Hennef"
            disabled={disabled}
            onChange={(e) => setDraft({ ...draft, postsFor: e.target.value })}
          />
        </SettingsRowLayout>
        <SettingsRowLayout title="Account des Projekts">
          <Input
            aria-label={`Account von ${projectName}`}
            className="h-8 w-64 max-w-full text-sm"
            value={draft.account ?? ''}
            maxLength={60}
            placeholder="@gruene_hennef"
            disabled={disabled}
            onChange={(e) => setDraft({ ...draft, account: e.target.value })}
          />
        </SettingsRowLayout>
        <SettingsRowLayout title="Landesverband">
          <FriendSelect
            label={`Landesverband von ${projectName}`}
            value={draft.landesverband}
            noneLabel="Kein Landesverband vorgegeben"
            options={LANDESVERBAND_OPTIONS}
            disabled={disabled}
            onChange={(next) =>
              setDraft({ ...draft, landesverband: next as FriendLandesverband | null })
            }
          />
        </SettingsRowLayout>
        <SettingsRow id="friends.social.projekt_vorgaben">
          <Button type="submit" size="sm" variant="secondary" disabled={disabled || !changed}>
            Für alle speichern
          </Button>
        </SettingsRow>
      </SettingsSection>
    </form>
  );
}

/** Die Grünerator Friends, je Friend eine Sektion; welche, sagt der Server. */
export default function GrueneratorFriendsSettings({
  friends,
}: {
  friends: readonly (typeof FRIENDS)[number][];
}) {
  return (
    <div className="flex flex-col gap-8">
      {friends.map((friend) => (
        <FriendSettingsBlock key={friend.id} friend={friend} />
      ))}
    </div>
  );
}
