import {
  LEGAL_CITY_MAX,
  LEGAL_EMAIL_MAX,
  LEGAL_NAME_MAX,
  LEGAL_POSTAL_CODE_MAX,
  LEGAL_STREET_MAX,
  siteFormLabel,
  siteLegalSchema,
  type SiteLegalDraft,
} from '@gruenerator/contracts';
import { Button, FieldError, Input, Label } from '@gruenerator/ui';
import { useId, useState } from 'react';

import { useDraftFormat } from '../../draft/useDraftFormat';
import { type SitesUser } from '../../SitesContext';

type RequiredKey = 'name' | 'street' | 'postal_code' | 'city' | 'email';

const FIELDS: ReadonlyArray<{
  key: RequiredKey;
  label: string;
  max: number;
  type?: 'email';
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
];

/**
 * What the Impressum has so far, filled up with the person's name and e-mail from the profile;
 * `fromProfile` says whether anything was filled in.
 */
export function legalPrefill(
  legal: SiteLegalDraft,
  user: SitesUser | null
): { legal: SiteLegalDraft; fromProfile: boolean } {
  const name = legal.name?.trim() ? null : user?.display_name?.trim() || null;
  const email = legal.email?.trim() ? null : user?.email?.trim() || null;
  // Empty strings, not missing keys: the schema then names each gap („Straße fehlt“).
  const blank = { name: '', street: '', postal_code: '', city: '', email: '' };
  return {
    legal: { ...blank, ...legal, ...(name ? { name } : {}), ...(email ? { email } : {}) },
    fromProfile: name !== null || email !== null,
  };
}

/**
 * Publishing with only the Impressum missing: its fields right under the publish button, then
 * one action that saves them and publishes. A first publish also fixes the address.
 */
export function LegalPublishDialog({
  initial,
  fromProfile,
  addressNote,
  busy,
  onSubmit,
}: {
  initial: SiteLegalDraft;
  /** Name or e-mail came from the profile. */
  fromProfile: boolean;
  /** `grsites.de/<handle>` before the first publish; null once the address is fixed. */
  addressNote: string | null;
  busy: boolean;
  onSubmit: (legal: SiteLegalDraft) => void;
}) {
  const [legal, setLegal] = useState<SiteLegalDraft>(initial);
  const [messages, setMessages] = useState<Partial<Record<RequiredKey, string>>>({});
  const label = siteFormLabel(useDraftFormat());
  const titleId = useId();

  const submit = () => {
    const result = siteLegalSchema.safeParse(legal);
    if (result.success) {
      setMessages({});
      onSubmit(legal);
      return;
    }
    const next: Partial<Record<RequiredKey, string>> = {};
    for (const issue of result.error.issues) {
      const key = issue.path[0] as RequiredKey;
      next[key] ??= issue.message;
    }
    setMessages(next);
  };

  return (
    <form
      aria-labelledby={titleId}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <h2 id={titleId} className="mb-2 text-xl font-bold text-foreground">
        Nur noch das Impressum
      </h2>
      <p className="mb-4 text-sm text-grey-600 dark:text-grey-400">
        Jede {label} braucht ein Impressum mit Name, Anschrift und E-Mail.
        {fromProfile && ' Name und E-Mail haben wir aus deinem Grünerator-Profil übernommen.'}
      </p>

      <div className="flex flex-col gap-3">
        {FIELDS.map(({ key, label, max, type, autoComplete }) => {
          const id = `publish-legal-${key}`;
          const message = messages[key];
          return (
            <div key={key} className="flex flex-col gap-1">
              <Label htmlFor={id}>{label}</Label>
              <Input
                id={id}
                type={type}
                autoComplete={autoComplete}
                value={legal[key] ?? ''}
                maxLength={max}
                aria-invalid={message ? true : undefined}
                aria-describedby={message ? `${id}-error` : undefined}
                onChange={(e) => setLegal((l) => ({ ...l, [key]: e.target.value }))}
              />
              <FieldError id={`${id}-error`} className="text-xs text-red-700 dark:text-red-400">
                {message}
              </FieldError>
            </div>
          );
        })}
      </div>

      {addressNote && (
        <p className="mt-4 text-sm text-grey-600 dark:text-grey-400">
          Die {label} steht dann unter{' '}
          <span className="font-semibold text-foreground">{addressNote}</span>. Diese Adresse lässt
          sich danach nicht mehr ändern.
        </p>
      )}

      <Button type="submit" className="mt-4 w-full" disabled={busy}>
        Übernehmen und veröffentlichen
      </Button>
    </form>
  );
}
