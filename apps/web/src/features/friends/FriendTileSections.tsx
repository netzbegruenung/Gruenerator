import {
  type FriendSettingsBody,
  type FriendSettingsResponse,
  type SocialFriendSettingsResponse,
} from '@gruenerator/contracts';
import { friendFallbacks, friendGlance } from '@gruenerator/shared/hooks';
import { cn, Switch } from '@gruenerator/ui';
import { ChevronDown } from 'lucide-react';
import { type ReactNode, useId, useState } from 'react';

import { DASH_FOCUS, DASH_MUTED } from '@/components/dashboard/dashboardStyles';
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
  id: 'when' | 'what' | 'delivery';
  title: string;
  glance: string;
  /** Ohne Nachricht bewirkt der Bereich nichts. */
  locked?: boolean;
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
    <div className="flex flex-col gap-2 pt-1 pb-2 text-base [&_button]:min-h-10 [&_input]:h-10 [&_input]:w-full [&_input]:text-base">
      <span aria-hidden="true">{label}</span>
      {children}
    </div>
  );
}

function groalaSections(settings: AssistenzSettings, set: SetPatch): Section[] {
  const off = !settings.proactive;
  const glance = friendGlance(settings);
  // Ältere Server nennen die Verbindungen nicht; dann bleibt der Schalter frei.
  const connected = settings.sources?.calendarConnected ?? true;
  return [
    {
      id: 'when',
      title: 'Wann',
      glance: glance.when,
      locked: off,
      content: (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 [&_[role=group]_button]:min-h-10">
          <WeekdayPicker
            value={settings.weekdays}
            disabled={off}
            onChange={(weekdays) => set({ weekdays })}
          />
          <HourSelect
            friendId="assistenz"
            label="Uhrzeit Groala"
            value={settings.runHour}
            disabled={off}
            className="w-52"
            onChange={(runHour) => set({ runHour })}
          />
        </div>
      ),
    },
    {
      id: 'what',
      title: 'Was drin steht',
      glance: glance.what,
      locked: off,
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
      id: 'delivery',
      title: 'Ton und Zustellung',
      glance: glance.delivery,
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
  const glance = friendGlance(settings);
  const fallback = friendFallbacks(settings);
  return [
    {
      id: 'when',
      title: 'Wann',
      glance: glance.when,
      locked: off,
      content: (
        <>
          <div className="flex min-h-11 items-center justify-between gap-3.5 text-base">
            <span aria-hidden="true">Uhrzeit</span>
            <HourSelect
              friendId="social"
              label="Uhrzeit Soli"
              value={settings.runHour}
              disabled={off}
              className="w-52"
              onChange={(runHour) => set({ runHour })}
            />
          </div>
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
      id: 'what',
      title: 'Worum es geht',
      glance: glance.what,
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
      id: 'delivery',
      title: 'Ton und Zustellung',
      glance: glance.delivery,
      content: (
        <>
          <ToneControl
            value={settings.tone}
            label="Ton von Soli"
            onChange={(tone) => set({ tone })}
          />
          <SwitchRow
            label="Sharepic-Entwurf mitschicken"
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

/** Die drei Bereiche einer Kachel als Akkordeon; offen ist höchstens einer. */
export function FriendTileSections({
  settings,
  set,
}: {
  settings: FriendSettingsResponse;
  set: SetPatch;
}) {
  const [openId, setOpenId] = useState<Section['id'] | null>(null);
  const baseId = useId();
  const sections =
    settings.friendId === 'assistenz' ? groalaSections(settings, set) : soliSections(settings, set);

  return (
    <div>
      {sections.map(({ id, title, glance, locked = false, content }) => {
        const open = openId === id && !locked;
        const bodyId = `${baseId}-${id}`;
        return (
          <div key={id}>
            <h3 className="m-0 [font-family:inherit] text-[17px] font-normal leading-normal">
              <button
                type="button"
                aria-expanded={open}
                aria-controls={open ? bodyId : undefined}
                disabled={locked}
                onClick={() => setOpenId(open ? null : id)}
                className={cn(
                  'flex min-h-[50px] w-full cursor-pointer items-center gap-3 rounded-md border-0 bg-transparent p-0 text-left disabled:cursor-not-allowed',
                  open && 'font-bold',
                  locked && DASH_MUTED,
                  DASH_FOCUS
                )}
              >
                <span className="shrink-0">{title}</span>{' '}
                <span
                  className={cn(
                    'min-w-0 flex-1 truncate text-right text-base',
                    DASH_MUTED,
                    open && 'invisible'
                  )}
                >
                  {glance}
                </span>
                <ChevronDown
                  aria-hidden
                  className={cn(
                    'size-[18px] shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none',
                    open && 'rotate-180'
                  )}
                />
              </button>
            </h3>
            {open && (
              <div id={bodyId} className="friend-unfold pt-1 pb-3.5">
                {content}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
