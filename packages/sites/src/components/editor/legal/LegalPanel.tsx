import {
  LEGAL_CITY_MAX,
  LEGAL_EMAIL_MAX,
  LEGAL_NAME_MAX,
  LEGAL_POSTAL_CODE_MAX,
  LEGAL_STREET_MAX,
  SITE_PHONE_MAX,
  siteLegalSchema,
  type SiteLegalDraft,
} from '@gruenerator/contracts';
import { Button, FieldError, Input, useAnnouncement } from '@gruenerator/ui';
import { useState } from 'react';

import { rememberedLegal } from '../../../hooks/legalSaveGate';
import { useFieldRegistry } from '../../../hooks/useFieldRegistry';
import { useLegalAutosave } from '../../../hooks/useLegalAutosave';
import { useSite, useSiteLocale } from '../../../hooks/useSite';
import { SaveStatusChip } from '../../common/SaveStatusChip';
import { Field } from '../common/Field';

import { suggestStreet } from './suggestStreet';

type LegalKey = keyof SiteLegalDraft;

const FIELDS: ReadonlyArray<{
  key: LegalKey;
  label: string;
  max: number;
  type?: 'email' | 'tel';
  autoComplete: string;
}> = [
  { key: 'name', label: 'Name', max: LEGAL_NAME_MAX, autoComplete: 'name' },
  {
    key: 'street',
    label: 'Straße und Hausnummer',
    max: LEGAL_STREET_MAX,
    autoComplete: 'street-address',
  },
  {
    key: 'postal_code',
    label: 'Postleitzahl',
    max: LEGAL_POSTAL_CODE_MAX,
    autoComplete: 'postal-code',
  },
  { key: 'city', label: 'Ort', max: LEGAL_CITY_MAX, autoComplete: 'address-level2' },
  { key: 'email', label: 'E-Mail', max: LEGAL_EMAIL_MAX, type: 'email', autoComplete: 'email' },
  {
    key: 'phone',
    label: 'Telefon (freiwillig)',
    max: SITE_PHONE_MAX,
    type: 'tel',
    autoComplete: 'tel',
  },
];

const HINT_DE =
  'Pflichtangaben nach § 5 DDG. Sie stehen im Impressum deiner Website. Ob sie für deine Lage vollständig sind, können wir nicht prüfen.';
const HINT_AT =
  'Pflichtangaben nach § 5 ECG und § 25 MedienG. Sie stehen im Impressum deiner Website. Ob sie für deine Lage vollständig sind, können wir nicht prüfen.';

function fieldMessage(key: LegalKey, value: string): string | null {
  if (key === 'phone') return null;
  const result = siteLegalSchema.shape[key].safeParse(value);
  return result.success ? null : (result.error.issues[0]?.message ?? null);
}

function LegalForm({ siteId, initial }: { siteId: string; initial: SiteLegalDraft }) {
  const locale = useSiteLocale();
  const { registerField, handleFieldFocus, handleFieldBlur } = useFieldRegistry();
  const [legal, setLegal] = useState<SiteLegalDraft>(initial);
  const [messages, setMessages] = useState<Partial<Record<LegalKey, string>>>({});
  const { status, retry } = useLegalAutosave(siteId, legal);
  useAnnouncement(status === 'error' ? 'Speichern fehlgeschlagen' : '', 'assertive');

  const onBlur = (key: LegalKey) => {
    handleFieldBlur();
    const message = fieldMessage(key, legal[key] ?? '');
    setMessages((m) => {
      const next = { ...m };
      if (message) next[key] = message;
      else delete next[key];
      return next;
    });
  };

  const apply = (street: string) => setLegal((l) => ({ ...l, street }));

  return (
    // The heading is the settings subview's (`settings-legal`).
    <section aria-labelledby="settings-legal">
      <p className="mb-md text-sm text-grey-600 dark:text-grey-400">
        {locale === 'de-AT' ? HINT_AT : HINT_DE}
      </p>

      {FIELDS.map(({ key, label, max, type, autoComplete }) => {
        const message = messages[key];
        const id = `legal-${key}`;
        return (
          <Field key={key} panel="legal" path={`legal.${key}`} htmlFor={id} label={label}>
            <Input
              ref={(el) => registerField(`legal.${key}`, el)}
              id={id}
              type={type}
              autoComplete={autoComplete}
              value={legal[key] ?? ''}
              maxLength={max}
              aria-invalid={message ? true : undefined}
              aria-describedby={message ? `${id}-error` : undefined}
              onChange={(e) => setLegal((l) => ({ ...l, [key]: e.target.value }))}
              onFocus={() => handleFieldFocus('legal', `legal.${key}`)}
              onBlur={() => onBlur(key)}
            />
            <FieldError id={`${id}-error`} className="text-xs text-red-700 dark:text-red-400">
              {message}
            </FieldError>
            {key === 'street' && <StreetSuggestion street={legal.street ?? ''} onApply={apply} />}
          </Field>
        );
      })}

      <LegalPreview legal={legal} />

      <div className="mt-md flex items-center gap-sm">
        {status === 'error' ? (
          <>
            <span className="text-xs text-red-700 dark:text-red-400">Speichern fehlgeschlagen</span>
            <Button type="button" variant="outline" size="sm" onClick={retry}>
              Erneut versuchen
            </Button>
          </>
        ) : (
          <SaveStatusChip status={status} />
        )}
      </div>
    </section>
  );
}

function StreetSuggestion({
  street,
  onApply,
}: {
  street: string;
  onApply: (street: string) => void;
}) {
  const suggestion = suggestStreet(street);
  if (suggestion === null) return null;
  return (
    <p className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-grey-600 dark:text-grey-400">
      <span>
        Üblich ist: <span className="font-semibold text-foreground">{suggestion}</span>
      </span>
      <Button
        type="button"
        variant="link"
        size="sm"
        className="h-auto p-0"
        onClick={() => onApply(suggestion)}
      >
        Übernehmen
      </Button>
    </p>
  );
}

/** The address block as the Impressum shows it, from the same fields. */
function LegalPreview({ legal }: { legal: SiteLegalDraft }) {
  const place = [legal.postal_code, legal.city].filter(Boolean).join(' ');
  const lines = (
    [
      ['name', legal.name],
      ['street', legal.street],
      ['place', place],
      ['email', legal.email],
      ['phone', legal.phone],
    ] as const
  ).filter(([, line]) => Boolean(line?.trim()));
  return (
    <figure className="mt-md rounded-[14px] bg-white p-4 shadow-[inset_0_0_0_1px_var(--color-grey-200)] dark:bg-grey-900 dark:shadow-[inset_0_0_0_1px_var(--color-grey-700)]">
      <figcaption className="mb-2 text-sm text-grey-600 dark:text-grey-400">
        So steht es im Impressum
      </figcaption>
      {lines.length > 0 ? (
        <address className="text-sm leading-relaxed not-italic text-foreground">
          {lines.map(([key, line]) => (
            <span key={key} className="block">
              {line}
            </span>
          ))}
        </address>
      ) : (
        <p className="text-sm text-grey-600 dark:text-grey-400">Noch keine Angaben</p>
      )}
    </figure>
  );
}

export function LegalPanel() {
  const { site } = useSite();
  if (!site) return null;
  return <LegalForm siteId={site.id} initial={rememberedLegal(site.id) ?? site.legal ?? {}} />;
}
