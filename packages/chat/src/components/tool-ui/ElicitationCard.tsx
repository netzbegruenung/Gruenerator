'use client';

import { type McpElicitationField, type McpElicitationOutcome } from '@gruenerator/contracts';
import { Checkbox, Input, Label, useAnnouncement } from '@gruenerator/ui';
import { Check, ExternalLink, MessageCircleQuestion, X } from 'lucide-react';
import { memo, useId, useState, type FormEvent } from 'react';

import { useReadonlyMode } from '../../context/ReadonlyModeContext';
import { productText } from '../../lib/instanceState';
import {
  answerElicitation,
  elicitationOutcomeLabel,
  initialElicitationValues,
  toElicitationContent,
  type ElicitationCard as Elicitation,
  type ElicitationValue,
} from '../../lib/mcpElicitation';
import { field as fieldSurface, inkButton, mono, paper } from '../assistant-ui/elements/surfaces';

const QUIET_BUTTON =
  'text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground/90 h-8 cursor-pointer rounded-full px-3 text-xs font-medium transition-[background-color,color,scale] duration-150 active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-60';
const PRIMARY_BUTTON = `inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-60 ${inkButton}`;

const INPUT_TYPE = {
  email: 'email',
  uri: 'url',
  date: 'date',
  'date-time': 'datetime-local',
} as const;

function ElicitationFieldInput({
  field,
  value,
  onChange,
}: {
  field: McpElicitationField;
  value: ElicitationValue;
  onChange: (value: ElicitationValue) => void;
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  const describedBy = field.description ? { 'aria-describedby': hintId } : {};
  const hint = field.description && (
    <p id={hintId} className="text-xs text-foreground-muted">
      {field.description}
    </p>
  );
  const label = (
    <>
      {field.label}
      {!field.required && field.type !== 'boolean' && (
        <span className="font-normal text-foreground-muted"> (freiwillig)</span>
      )}
    </>
  );

  if (field.type === 'boolean') {
    return (
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <Checkbox
            id={id}
            checked={value === true}
            onCheckedChange={(checked) => onChange(checked === true)}
            {...describedBy}
          />
          <Label htmlFor={id}>{label}</Label>
        </div>
        {hint}
      </div>
    );
  }

  if (field.type === 'multiselect') {
    const selected = Array.isArray(value) ? value : [];
    return (
      <fieldset className="space-y-1.5" {...describedBy}>
        <legend className="text-sm font-medium text-foreground">{label}</legend>
        {hint}
        {field.options.map((option, i) => (
          <div key={option.value} className="flex items-center gap-2">
            <Checkbox
              id={`${id}-${i}`}
              checked={selected.includes(option.value)}
              onCheckedChange={(checked) =>
                onChange(
                  checked === true
                    ? [...selected, option.value]
                    : selected.filter((v) => v !== option.value)
                )
              }
            />
            <Label htmlFor={`${id}-${i}`}>{option.label}</Label>
          </div>
        ))}
      </fieldset>
    );
  }

  const text = typeof value === 'string' ? value : '';
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      {hint}
      {field.type === 'select' ? (
        <select
          id={id}
          value={text}
          required={field.required}
          onChange={(e) => onChange(e.target.value)}
          className="h-11 w-full rounded-sm border border-grey-500 bg-input-bg px-sm text-sm text-input-text outline-none focus-visible:ring-[3px] focus-visible:ring-ring pointer-coarse:text-base"
          {...describedBy}
        >
          <option value="">{field.required ? 'Bitte auswählen' : 'Keine Angabe'}</option>
          {field.options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      ) : field.type === 'number' ? (
        <Input
          id={id}
          type="number"
          step={field.integer ? 1 : 'any'}
          value={text}
          required={field.required}
          onChange={(e) => onChange(e.target.value)}
          {...(field.minimum != null && { min: field.minimum })}
          {...(field.maximum != null && { max: field.maximum })}
          {...describedBy}
        />
      ) : (
        <Input
          id={id}
          type={field.format ? INPUT_TYPE[field.format] : 'text'}
          // The browser must not offer the person's data to a stranger's form.
          autoComplete="off"
          value={text}
          required={field.required}
          onChange={(e) => onChange(e.target.value)}
          {...(field.minLength != null && { minLength: field.minLength })}
          {...(field.maxLength != null && { maxLength: field.maxLength })}
          {...describedBy}
        />
      )}
    </div>
  );
}

/**
 * A connected server asks the person for input while its call is open (MCP
 * elicitation). The text is the server's: the head names who asks and says that
 * it is not the Grünerator, and an address opens only on a click.
 */
export const ElicitationCard = memo(function ElicitationCard({
  elicitation,
  isRunning,
}: {
  elicitation: Elicitation;
  /** False once the turn is over: nobody is waiting for an answer any more. */
  isRunning: boolean;
}) {
  const readonly = useReadonlyMode();
  const [answered, setAnswered] = useState<McpElicitationOutcome | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [values, setValues] = useState(() =>
    elicitation.mode === 'form' ? initialElicitationValues(elicitation.fields) : {}
  );
  const outcome = elicitation.outcome ?? answered ?? (isRunning ? null : 'cancel');
  useAnnouncement(error ?? '', 'assertive');
  useAnnouncement(
    outcome
      ? `${elicitation.serverName}: ${elicitationOutcomeLabel(elicitation.mode, outcome)}`
      : readonly
        ? ''
        : `${elicitation.serverName} stellt dir eine Frage.`,
    'polite'
  );

  if (outcome) {
    const Icon = outcome === 'accept' ? Check : X;
    return (
      <div className="my-2 text-sm">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-primary/5 px-2.5 py-1">
          <Icon
            className={`h-3.5 w-3.5 ${outcome === 'accept' ? 'text-primary' : 'text-foreground-muted'}`}
          />
          <span className="font-medium text-foreground">{elicitation.serverName}</span>
          <span className="text-foreground-muted">&middot;</span>
          <span className="text-foreground-muted">
            {elicitationOutcomeLabel(elicitation.mode, outcome)}
          </span>
        </div>
      </div>
    );
  }
  if (readonly) return null;

  const answer = async (action: 'accept' | 'decline'): Promise<void> => {
    setBusy(true);
    setError(null);
    const result = await answerElicitation(elicitation.elicitationId, {
      action,
      ...(action === 'accept' &&
        elicitation.mode === 'form' && {
          content: toElicitationContent(elicitation.fields, values),
        }),
    });
    setBusy(false);
    if (result.status === 'sent') setAnswered(action);
    else if (result.status === 'gone') setAnswered('cancel');
    else setError(result.message);
  };
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    void answer('accept');
  };
  const declineButton = (
    <button
      type="button"
      onClick={() => void answer('decline')}
      disabled={busy}
      className={QUIET_BUTTON}
    >
      Ablehnen
    </button>
  );
  const minutes = Math.max(1, Math.round(elicitation.timeoutSeconds / 60));

  return (
    <div className={`my-5 rounded-[20px] px-4 py-3.5 ${paper}`}>
      <div className="mb-3 flex items-start gap-2.5">
        <span className="bg-foreground/[0.05] flex size-7 shrink-0 items-center justify-center rounded-lg text-primary">
          <MessageCircleQuestion className="size-3.5" />
        </span>
        <div className="min-w-0">
          <p className="text-[13.5px] font-medium text-foreground">
            {elicitation.serverName} fragt dich
          </p>
          <p className="mt-0.5 text-xs text-foreground-muted">
            {productText('Diese Frage kommt vom verbundenen Dienst, nicht vom Grünerator.')} Sie
            bleibt etwa {minutes === 1 ? 'eine Minute' : `${minutes} Minuten`} offen.
          </p>
        </div>
      </div>
      <div className="ms-[38px]">
        <p className="mb-3 text-sm break-words whitespace-pre-wrap text-foreground">
          {elicitation.message}
        </p>
        {elicitation.mode === 'form' ? (
          <form onSubmit={submit} className="space-y-3">
            {elicitation.fields.map((field) => (
              <ElicitationFieldInput
                key={field.name}
                field={field}
                value={values[field.name] ?? ''}
                onChange={(value) => setValues((prev) => ({ ...prev, [field.name]: value }))}
              />
            ))}
            <p className="text-xs text-foreground-muted">
              Deine Antwort geht an {elicitation.serverName}. Gib hier keine Passwörter oder
              Zugangsdaten ein.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button type="submit" disabled={busy} className={PRIMARY_BUTTON}>
                <Check className="h-3.5 w-3.5" />
                Antwort senden
              </button>
              {declineButton}
            </div>
          </form>
        ) : (
          <>
            <p className={`mb-2 rounded-xl p-2 break-all text-foreground ${mono} ${fieldSurface}`}>
              {elicitation.url}
            </p>
            <p className="mb-3 text-xs text-foreground-muted">
              {productText(
                'Prüfe die Adresse, bevor du sie öffnest. Sie gehört nicht zum Grünerator.'
              )}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={elicitation.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => void answer('accept')}
                className={PRIMARY_BUTTON}
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Seite öffnen
              </a>
              {declineButton}
            </div>
          </>
        )}
        {error && <p className="mt-2 text-xs text-[var(--error-red)]">{error}</p>}
      </div>
    </div>
  );
});
