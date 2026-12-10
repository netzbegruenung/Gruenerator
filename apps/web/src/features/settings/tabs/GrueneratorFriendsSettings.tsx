/**
 * Die Einstellungen der Grünerator Friends (experimentell, nur Instanz-Admins):
 * je Friend ein Block mit „Meldet sich von selbst", Uhrzeit, Sharepic, Mail,
 * wofür und als wer die Person postet, was er liest und wie er schreibt.
 *
 * Gespeichert wird jede Änderung sofort über `PUT /api/friends/:id/settings`
 * (nur die geänderten Felder); Texte beim Verlassen des Felds. Was leer bleibt,
 * nimmt der Server aus den Rollen — die Vorschläge stehen unter dem Feld.
 */
import {
  FRIEND_LANDESVERBAND_LABELS,
  FRIEND_RUN_HOURS,
  type FriendId,
  type FriendLandesverband,
  type FriendPlatform,
  type FriendSettingsBody,
  type FriendSettingsResponse,
  type FriendTone,
} from '@gruenerator/contracts';
import { FRIENDS } from '@gruenerator/shared/agents';
import { ApiError, getContractsClient } from '@gruenerator/shared/api';
import { Button, Checkbox, Input, Switch, useAnnouncement } from '@gruenerator/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Megaphone } from 'lucide-react';
import { useState } from 'react';

import SegmentedControl from '../components/SegmentedControl';
import { ROW_TEXT_INDENT, SettingsList, SettingsListRow } from '../components/SettingsListRow';
import SettingsRow from '../components/SettingsRow';
import SettingsSection from '../components/SettingsSection';

const settingsKey = (friendId: FriendId) => ['friends', 'settings', friendId] as const;

const TONES: { value: FriendTone; label: string }[] = [
  { value: 'locker', label: 'Locker' },
  { value: 'sachlich', label: 'Sachlich' },
  { value: 'knapp', label: 'Knapp' },
];

const PLATFORMS: { value: FriendPlatform; label: string }[] = [
  { value: 'instagram', label: 'Instagram' },
  { value: 'facebook', label: 'Facebook' },
];

const HOURS = Array.from(
  { length: FRIEND_RUN_HOURS.last - FRIEND_RUN_HOURS.first + 1 },
  (_, i) => FRIEND_RUN_HOURS.first + i
);

const SELECT_CLASS =
  'h-8 rounded-md border border-grey-300 bg-background px-2 text-sm dark:border-grey-700';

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
  // Offen, solange es nur einen Friend gibt: die Suche springt sonst auf
  // Zeilen, die zugeklappt gar nicht im Dokument stehen.
  const [open, setOpen] = useState(FRIENDS.length === 1);
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  useAnnouncement(error ?? '', 'assertive');

  const { data: settings, isError } = useQuery({
    queryKey: settingsKey(friendId),
    queryFn: async () => {
      const res = await getContractsClient().friends.getSettings({ params: { friendId } });
      if (res.status !== 200) throw new ApiError(res.status, 'Friend-Einstellungen nicht geladen');
      return res.body;
    },
  });

  const save = useMutation({
    mutationFn: async (patch: FriendSettingsBody) => {
      const res = await getContractsClient().friends.settings({
        params: { friendId },
        body: patch,
      });
      if (res.status !== 200)
        throw new ApiError(res.status, 'Friend-Einstellung nicht gespeichert');
      return res.body;
    },
    onMutate: async (patch) => {
      await queryClient.cancelQueries({ queryKey: settingsKey(friendId) });
      const previous = queryClient.getQueryData<FriendSettingsResponse>(settingsKey(friendId));
      if (previous) queryClient.setQueryData(settingsKey(friendId), { ...previous, ...patch });
      return { previous };
    },
    onSuccess: (body) => {
      queryClient.setQueryData(settingsKey(friendId), body);
      setError(null);
      // Die Seitenleiste zeigt „Meldet sich von selbst" aus der Friends-Liste.
      void queryClient.invalidateQueries({ queryKey: ['friends'], exact: true });
    },
    onError: (_error, _patch, context) => {
      if (context?.previous) queryClient.setQueryData(settingsKey(friendId), context.previous);
      setError('Die Einstellung konnte nicht gespeichert werden.');
    },
  });

  const status = !settings
    ? null
    : !settings.proactive
      ? 'Meldet sich nicht von selbst'
      : `Meldet sich ab ${settings.runHour ?? FRIEND_RUN_HOURS.first} Uhr${settings.sharepic ? ' · mit Sharepic' : ''}`;
  const panelId = `friend-settings-${friendId}`;

  return (
    <SettingsListRow
      mark={<Megaphone className="size-4" />}
      name={title}
      meta={isError ? 'Einstellungen konnten nicht geladen werden' : status}
      actions={
        <Button
          variant="ghost"
          size="sm"
          aria-expanded={open}
          aria-controls={panelId}
          aria-label={`Einstellungen von ${title} ${open ? 'zuklappen' : 'aufklappen'}`}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? 'Zuklappen' : 'Einstellungen'}
        </Button>
      }
    >
      {open && settings && (
        <div id={panelId} className={ROW_TEXT_INDENT}>
          <FriendSettingsRows
            title={title}
            settings={settings}
            set={(patch) => save.mutate(patch)}
            saving={save.isPending}
            error={error}
          />
        </div>
      )}
    </SettingsListRow>
  );
}

function FriendSettingsRows({
  title,
  settings,
  set,
  saving,
  error,
}: {
  title: string;
  settings: FriendSettingsResponse;
  set: (patch: FriendSettingsBody) => void;
  saving: boolean;
  error: string | null;
}) {
  const suggestions = settings.suggestions;
  const roleLv = suggestions?.landesverband ?? null;
  const lvValue = settings.landesverband ?? '';
  const off = !settings.proactive;

  return (
    <div className="divide-y divide-grey-200 border-t border-grey-200 dark:divide-grey-800 dark:border-grey-800">
      <SettingsRow id="friends.social.proaktiv">
        <Switch
          checked={settings.proactive}
          onCheckedChange={(checked) => set({ proactive: checked })}
          aria-label={`${title} meldet sich von selbst`}
        />
      </SettingsRow>
      {settings.pausedReason === 'failures' && (
        <p className="m-0 py-2 text-sm text-grey-600 dark:text-grey-400">
          Nach mehreren Fehlschlägen an einem Tag hat er sich selbst abgeschaltet.
        </p>
      )}

      <SettingsRow id="friends.social.uhrzeit">
        <select
          aria-label="Frühestens ab"
          className={SELECT_CLASS}
          value={settings.runHour ?? ''}
          disabled={off}
          onChange={(e) => set({ runHour: e.target.value ? Number(e.target.value) : null })}
        >
          <option value="">Ab {FRIEND_RUN_HOURS.first} Uhr (Standard)</option>
          {HOURS.map((h) => (
            <option key={h} value={h}>
              Ab {h} Uhr
            </option>
          ))}
        </select>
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

      <SettingsRow id="friends.social.postet_fuer">
        <div className="flex flex-col items-end gap-1.5">
          <TextSetting
            key={settings.postsFor ?? ''}
            label="Wofür postest du?"
            value={settings.postsFor}
            placeholder={suggestions?.postsFor[0] ?? 'z. B. Ortsverband Alfter'}
            maxLength={120}
            disabled={saving}
            onSave={(next) => set({ postsFor: next })}
          />
          {suggestions && suggestions.postsFor.length > 0 && (
            <div className="flex max-w-64 flex-wrap justify-end gap-1">
              {suggestions.postsFor.map((option) => (
                <button
                  key={option}
                  type="button"
                  className="rounded-full border border-grey-200 px-2 py-0.5 text-xs text-grey-700 hover:bg-grey-100 dark:border-grey-700 dark:text-grey-300 dark:hover:bg-grey-800"
                  aria-pressed={settings.postsFor === option}
                  onClick={() => set({ postsFor: option })}
                >
                  {option}
                </button>
              ))}
            </div>
          )}
          {!settings.postsFor && suggestions?.postsFor[0] && (
            <p className="m-0 text-xs text-grey-500 dark:text-grey-400">
              Leer: „{suggestions.postsFor[0]}“ aus deinen Rollen
            </p>
          )}
        </div>
      </SettingsRow>

      <SettingsRow id="friends.social.account">
        <TextSetting
          key={settings.account ?? ''}
          label="Dein Account"
          value={settings.account}
          placeholder="@gruene_hennef"
          maxLength={60}
          disabled={saving}
          onSave={(next) => set({ account: next })}
        />
      </SettingsRow>

      <SettingsRow id="friends.social.landesverband">
        <select
          aria-label="Landesverband"
          className={SELECT_CLASS}
          value={lvValue}
          onChange={(e) =>
            set({
              landesverband: e.target.value ? (e.target.value as FriendLandesverband) : null,
            })
          }
        >
          <option value="">
            {roleLv
              ? `Aus deinen Rollen: ${FRIEND_LANDESVERBAND_LABELS[roleLv]}`
              : 'Aus deinen Rollen: keiner'}
          </option>
          {(Object.keys(FRIEND_LANDESVERBAND_LABELS) as FriendLandesverband[]).map((code) => (
            <option key={code} value={code}>
              {FRIEND_LANDESVERBAND_LABELS[code]}
            </option>
          ))}
        </select>
      </SettingsRow>

      <SettingsRow id="friends.social.plattformen">
        <div className="flex gap-4">
          {PLATFORMS.map((p) => {
            const checked = settings.platforms.includes(p.value);
            // Mindestens eine Plattform: die letzte lässt sich nicht abwählen.
            const last = checked && settings.platforms.length === 1;
            return (
              <label key={p.value} className="flex items-center gap-1.5 text-sm">
                <Checkbox
                  checked={checked}
                  disabled={last}
                  onCheckedChange={(next) =>
                    set({
                      platforms: next
                        ? [...settings.platforms, p.value]
                        : settings.platforms.filter((v) => v !== p.value),
                    })
                  }
                />
                {p.label}
              </label>
            );
          })}
        </div>
      </SettingsRow>

      <SettingsRow id="friends.social.jahrestage">
        <Switch
          checked={settings.anniversaries}
          onCheckedChange={(checked) => set({ anniversaries: checked })}
          aria-label="An Jahrestage erinnern"
        />
      </SettingsRow>

      <SettingsRow id="friends.social.ton">
        <SegmentedControl
          aria-label="Ton"
          value={settings.tone}
          options={TONES}
          onChange={(tone) => set({ tone })}
        />
      </SettingsRow>

      {error && <p className="m-0 py-2 text-sm text-red-700 dark:text-red-300">{error}</p>}
    </div>
  );
}

/** Die Grünerator Friends, je Friend eine Zeile. Gerendert nur für Instanz-Admins. */
export default function GrueneratorFriendsSettings() {
  return (
    <SettingsSection
      title="Grünerator Friends"
      description="Chats, die sich von selbst melden, wenn es einen Anlass gibt."
      aside={
        <span className="rounded-full bg-grey-100 px-2 py-0.5 text-xs text-grey-600 dark:bg-grey-800 dark:text-grey-300">
          Experiment · nur Admins
        </span>
      }
    >
      <SettingsList>
        {FRIENDS.map((friend) => (
          <FriendSettingsBlock key={friend.id} friend={friend} />
        ))}
      </SettingsList>
    </SettingsSection>
  );
}
