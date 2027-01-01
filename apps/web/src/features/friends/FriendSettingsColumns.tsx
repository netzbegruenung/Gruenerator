import {
  type FriendSettingsBody,
  type FriendSettingsResponse,
  type SocialFriendSettingsResponse,
} from '@gruenerator/contracts';
import { friendFallbacks } from '@gruenerator/shared/hooks';
import { cn, Switch } from '@gruenerator/ui';
import { type ReactNode } from 'react';

import { CARD_SUBTITLE } from './friendStyles';

import { DASH_MUTED } from '@/components/dashboard/dashboardStyles';
import {
  HourSelect,
  PlatformPicker,
  TextSetting,
  ToneControl,
  WeekdayPicker,
} from '@/features/settings/friends/friendControls';

type AssistenzSettings = Extract<FriendSettingsResponse, { friendId: 'assistenz' }>;
type SetPatch = (patch: FriendSettingsBody) => void;

interface Section {
  title: string;
  content: ReactNode;
}

/** Eine Zeile mit Schalter; `hint` sagt, warum er gesperrt ist. */
function SwitchRow({
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  hint?: string | null;
  checked: boolean;
  disabled: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-3.5 text-base leading-tight">
      <span className={cn(disabled && DASH_MUTED)}>
        {label}
        {hint && <span className={cn('block text-sm', DASH_MUTED)}>{hint}</span>}
      </span>
      <Switch checked={checked} disabled={disabled} onCheckedChange={onChange} aria-label={label} />
    </div>
  );
}

function FieldRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 pb-2.5 text-base [&_button]:min-h-11 [&_input]:h-11 [&_input]:w-full [&_input]:text-base">
      <span aria-hidden="true" className={cn('text-sm', DASH_MUTED)}>
        {label}
      </span>
      {children}
    </div>
  );
}

function groalaSections(settings: AssistenzSettings, set: SetPatch): Section[] {
  const off = !settings.proactive;
  // Ältere Server nennen die Verbindungen nicht; dann bleibt der Schalter frei.
  const connected = settings.sources?.calendarConnected ?? true;
  return [
    {
      title: 'Wann',
      content: (
        <div className="flex flex-col gap-2.5 [&_[role=group]_button]:min-h-11">
          <WeekdayPicker
            value={settings.weekdays}
            disabled={off}
            onChange={(weekdays) => set({ weekdays })}
          />
          <FieldRow label="Uhrzeit">
            <HourSelect
              friendId="assistenz"
              label="Uhrzeit Groala"
              value={settings.runHour}
              disabled={off}
              className="w-full"
              onChange={(runHour) => set({ runHour })}
            />
          </FieldRow>
        </div>
      ),
    },
    {
      title: 'Was drin steht',
      content: (
        <>
          <SwitchRow
            label="Boards und Projekte"
            checked={settings.readBoards}
            disabled={off}
            onChange={(readBoards) => set({ readBoards })}
          />
          <SwitchRow
            label="Kalender"
            hint={connected ? null : 'Noch kein Kalender verbunden'}
            checked={settings.readCalendar}
            // Ohne Verbindung lässt er sich nur noch ausschalten.
            disabled={off || (!connected && !settings.readCalendar)}
            onChange={(readCalendar) => set({ readCalendar })}
          />
          <SwitchRow
            label="Lage des Tages"
            checked={settings.lagebild}
            disabled={off}
            onChange={(lagebild) => set({ lagebild })}
          />
          <SwitchRow
            label="Neues von den Grünen"
            checked={settings.partyNews}
            disabled={off}
            onChange={(partyNews) => set({ partyNews })}
          />
          <SwitchRow
            label="Rückblick und Vorschläge"
            checked={settings.recap}
            disabled={off}
            onChange={(recap) => set({ recap })}
          />
        </>
      ),
    },
    {
      title: 'Ton und Zustellung',
      content: (
        <>
          <ToneControl
            value={settings.tone}
            label="Ton von Groala"
            onChange={(tone) => set({ tone })}
          />
          <SwitchRow
            label="Push aufs Handy"
            checked={settings.push}
            disabled={off}
            onChange={(push) => set({ push })}
          />
          <SwitchRow
            label="Auch per Mail"
            checked={settings.email}
            disabled={off}
            onChange={(email) => set({ email })}
          />
        </>
      ),
    },
  ];
}

function soliSections(settings: SocialFriendSettingsResponse, set: SetPatch): Section[] {
  const off = !settings.proactive;
  const fallback = friendFallbacks(settings);
  return [
    {
      title: 'Wann',
      content: (
        <>
          <FieldRow label="Uhrzeit">
            <HourSelect
              friendId="social"
              label="Uhrzeit Soli"
              value={settings.runHour}
              disabled={off}
              className="w-full"
              onChange={(runHour) => set({ runHour })}
            />
          </FieldRow>
          <SwitchRow
            label="Jahrestage"
            checked={settings.anniversaries}
            disabled={off}
            onChange={(anniversaries) => set({ anniversaries })}
          />
        </>
      ),
    },
    {
      title: 'Worum es geht',
      content: (
        <>
          <FieldRow label="Wofür postest du?">
            <TextSetting
              key={`for-${settings.postsFor ?? ''}`}
              label="Wofür postest du?"
              value={settings.postsFor}
              placeholder={fallback.postsFor ?? 'z. B. Ortsverband Alfter'}
              maxLength={120}
              disabled={false}
              onSave={(postsFor) => set({ postsFor })}
            />
          </FieldRow>
          <FieldRow label="Dein Account">
            <TextSetting
              key={`account-${settings.account ?? ''}`}
              label="Dein Account"
              value={settings.account}
              placeholder={fallback.account ?? '@gruene_hennef'}
              maxLength={60}
              disabled={false}
              onSave={(account) => set({ account })}
            />
          </FieldRow>
          <FieldRow label="Plattformen">
            <PlatformPicker
              value={settings.platforms}
              ariaLabel="Plattformen"
              onChange={(platforms) => set({ platforms })}
            />
          </FieldRow>
        </>
      ),
    },
    {
      title: 'Ton und Zustellung',
      content: (
        <>
          <ToneControl
            value={settings.tone}
            label="Ton von Soli"
            onChange={(tone) => set({ tone })}
          />
          <SwitchRow
            label="Sharepic mitschicken"
            checked={settings.sharepic}
            disabled={off}
            onChange={(sharepic) => set({ sharepic })}
          />
          <SwitchRow
            label="Auch per Mail"
            checked={settings.email}
            disabled={off}
            onChange={(email) => set({ email })}
          />
        </>
      ),
    },
  ];
}

/** Die Einstellungen eines Friends in drei Spalten, schmal untereinander. */
export function FriendSettingsColumns({
  settings,
  set,
}: {
  settings: FriendSettingsResponse;
  set: SetPatch;
}) {
  const sections =
    settings.friendId === 'assistenz' ? groalaSections(settings, set) : soliSections(settings, set);
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,220px),1fr))] gap-x-[clamp(32px,5vw,72px)] gap-y-5">
      {sections.map(({ title, content }) => (
        <div key={title} className="min-w-0">
          <h4 className={CARD_SUBTITLE}>{title}</h4>
          {content}
        </div>
      ))}
    </div>
  );
}
