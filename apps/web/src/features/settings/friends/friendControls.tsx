/** Die Bausteine, die die Einstellungs-Blöcke der Friends im Web teilen. */
import {
  FRIEND_CLOUD_FOLDERS_MAX,
  FRIEND_RUN_HOURS,
  friendToneSchema,
  type FriendId,
  type FriendPlatform,
  type FriendSettingsBody,
  type FriendSettingsResponse,
  type FriendTone,
} from '@gruenerator/contracts';
import {
  FRIEND_TONE_LABELS,
  FRIEND_WEEKDAYS,
  friendFolderKey,
  toggleFriendWeekday,
} from '@gruenerator/shared/hooks';
import {
  Button,
  cn,
  Input,
  pillActive,
  pillBase,
  PillGroup,
  pillInactive,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  toast,
} from '@gruenerator/ui';
import { useState } from 'react';

import SegmentedControl from '../components/SegmentedControl';
import { SettingsRowLayout } from '../components/SettingsRow';
import { getSettingsEntry } from '../settingsCatalog';

const TONES = friendToneSchema.options.map((value) => ({
  value,
  label: FRIEND_TONE_LABELS[value],
}));

const PLATFORMS: { value: FriendPlatform; label: string }[] = [
  { value: 'instagram', label: 'Instagram' },
  { value: 'facebook', label: 'Facebook' },
];

const NONE = '__none';

/** Ein Auswahlfeld mit einem Eintrag für „nichts gewählt"; Radix erlaubt keinen leeren Wert. */
export function FriendSelect({
  label,
  value,
  noneLabel,
  options,
  onChange,
  disabled,
  className,
}: {
  label: string;
  value: string | null;
  noneLabel: string;
  options: { value: string; label: string }[];
  onChange: (next: string | null) => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <Select
      value={value ?? NONE}
      onValueChange={(next) => onChange(next === NONE ? null : next)}
      disabled={disabled}
    >
      <SelectTrigger size="sm" aria-label={label} className={cn('w-64 max-w-full', className)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NONE}>{noneLabel}</SelectItem>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function HourSelect({
  friendId,
  label,
  value,
  disabled,
  onChange,
  className,
}: {
  friendId: FriendId;
  label: string;
  value: number | null;
  disabled: boolean;
  onChange: (next: number | null) => void;
  className?: string;
}) {
  const { first, last, start } = FRIEND_RUN_HOURS[friendId];
  return (
    <FriendSelect
      label={label}
      value={value === null ? null : String(value)}
      noneLabel={`Ab ${start} Uhr (Standard)`}
      options={Array.from({ length: last - first + 1 }, (_, i) => ({
        value: String(first + i),
        label: `Ab ${first + i} Uhr`,
      }))}
      disabled={disabled}
      className={className}
      onChange={(next) => onChange(next === null ? null : Number(next))}
    />
  );
}

export function WeekdayPicker({
  value,
  disabled,
  onChange,
}: {
  value: number[];
  disabled: boolean;
  onChange: (next: number[]) => void;
}) {
  return (
    <div role="group" aria-label="Wochentage" className="flex flex-wrap gap-1.5">
      {FRIEND_WEEKDAYS.map(({ day, short, name }) => {
        const pressed = value.includes(day);
        const next = toggleFriendWeekday(value, day);
        return (
          <button
            key={day}
            type="button"
            aria-pressed={pressed}
            // Mindestens ein Tag: der letzte lässt sich nicht abwählen.
            aria-disabled={next === null || undefined}
            disabled={disabled}
            onClick={() => {
              if (next) onChange(next);
            }}
            className={cn(
              pillBase,
              'min-w-9 justify-center disabled:cursor-not-allowed disabled:opacity-50',
              pressed ? pillActive : pillInactive
            )}
          >
            <span aria-hidden>{short}</span>
            <span className="sr-only">{name}</span>
          </button>
        );
      })}
    </div>
  );
}

export function PlatformPicker({
  value,
  ariaLabel,
  onChange,
}: {
  value: FriendPlatform[];
  ariaLabel: string;
  onChange: (next: FriendPlatform[]) => void;
}) {
  return (
    <PillGroup
      config={{
        key: 'platforms',
        multiple: true,
        options: PLATFORMS.map((p) => ({ id: p.value, label: p.label })),
      }}
      value={value}
      ariaLabel={ariaLabel}
      onChange={(next) => {
        // Mindestens eine Plattform: die letzte lässt sich nicht abwählen.
        if (Array.isArray(next) && next.length > 0) onChange(next as FriendPlatform[]);
      }}
    />
  );
}

/**
 * Ein Textfeld, das beim Verlassen speichert — nicht bei jedem Tastendruck.
 * Ein neuer gespeicherter Wert setzt den Entwurf über den `key` am Aufrufer zurück.
 */
export function TextSetting({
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
        const next = draft.trim();
        if (next !== (value ?? '')) onSave(next);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
      }}
    />
  );
}

export function FolderPicker({
  settings,
  set,
  ariaLabel,
}: {
  settings: FriendSettingsResponse;
  set: (patch: FriendSettingsBody) => void;
  ariaLabel: string;
}) {
  const cloudFolders = settings.sources?.cloudFolders ?? [];
  if (cloudFolders.length === 0) {
    return <span className="text-sm text-muted-foreground">Kein Ordner verbunden</span>;
  }
  return (
    <PillGroup
      config={{
        key: 'cloudFolders',
        multiple: true,
        options: cloudFolders.map((f) => ({ id: friendFolderKey(f), label: f.label })),
      }}
      value={settings.cloudFolders.map(friendFolderKey)}
      ariaLabel={ariaLabel}
      onChange={(next) => {
        const keys = Array.isArray(next) ? next : [];
        if (keys.length > FRIEND_CLOUD_FOLDERS_MAX) {
          toast.error(`Höchstens ${FRIEND_CLOUD_FOLDERS_MAX} Ordner.`);
          return;
        }
        set({
          cloudFolders: cloudFolders
            .filter((f) => keys.includes(friendFolderKey(f)))
            .map(({ connectionId, path }) => ({ connectionId, path })),
        });
      }}
    />
  );
}

/** Ohne verbundenen Kalender lässt er sich nur noch ausschalten. */
export function CalendarRow({
  id,
  settings,
  set,
  off,
  ariaLabel,
  onConnect,
}: {
  id: string;
  settings: FriendSettingsResponse;
  set: (patch: FriendSettingsBody) => void;
  off: boolean;
  ariaLabel: string;
  /** Führt zu den Konnektoren, solange kein Kalender verbunden ist. */
  onConnect?: () => void;
}) {
  const { title, description } = getSettingsEntry(id);
  const connected = settings.sources?.calendarConnected ?? false;
  return (
    <SettingsRowLayout
      id={id}
      title={title}
      description={withHint(description, connected ? null : 'Noch kein Kalender verbunden')}
    >
      <div className="flex items-center gap-sm">
        {!connected && onConnect && (
          <Button type="button" variant="link" size="sm" onClick={onConnect}>
            Konnektoren öffnen
          </Button>
        )}
        <Switch
          checked={settings.readCalendar}
          disabled={off || (!connected && !settings.readCalendar)}
          onCheckedChange={(checked) => set({ readCalendar: checked })}
          aria-label={ariaLabel}
        />
      </div>
    </SettingsRowLayout>
  );
}

export function ConnectorSelect({
  settings,
  set,
  label,
}: {
  settings: FriendSettingsResponse;
  set: (patch: FriendSettingsBody) => void;
  label: string;
}) {
  const connectors = settings.sources?.connectors ?? [];
  return (
    <FriendSelect
      label={label}
      value={settings.connectorId}
      noneLabel={connectors.length === 0 ? 'Kein Konnektor verbunden' : 'Keiner'}
      options={connectors.map((c) => ({ value: c.id, label: c.name }))}
      disabled={connectors.length === 0 && !settings.connectorId}
      onChange={(next) => set({ connectorId: next })}
    />
  );
}

export function ToneControl({
  value,
  label,
  onChange,
}: {
  value: FriendTone;
  label: string;
  onChange: (next: FriendTone) => void;
}) {
  return <SegmentedControl aria-label={label} value={value} options={TONES} onChange={onChange} />;
}

/** Die Beschreibung der Zeile, um einen Hinweis ergänzt. */
export const withHint = (description: string | null | undefined, hint: string | null) =>
  [description, hint].filter(Boolean).join('. ');
