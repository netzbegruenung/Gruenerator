import { GREENDESK_LOGIN_PROVIDER, signInWithProvider } from '@gruenerator/shared/auth';
import { Button, useAnnouncement } from '@gruenerator/ui';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { useInstantAuth } from '../../hooks/useAuth';

const REDIRECTING = 'Weiterleitung zur Anmeldung…';
const FAILED = 'Die Anmeldung ließ sich nicht starten. Bitte versuche es noch einmal.';

const AUTH_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '/api';

/**
 * The one button that hands over to Greendesk's identity provider. Sign-up is
 * the same flow: the provider's page offers „Registrieren“.
 */
export const GreendeskAuthButton = ({
  label,
  redirectTo,
}: {
  label: string;
  redirectTo: string;
}) => {
  const { setLoginIntent } = useInstantAuth();
  const [state, setState] = useState<'idle' | 'redirecting' | 'failed'>('idle');

  useAnnouncement(state === 'redirecting' ? REDIRECTING : '');
  useAnnouncement(state === 'failed' ? FAILED : '', 'assertive');

  const start = () => {
    setState('redirecting');
    setLoginIntent();
    // TODO(greendesk merge): the provider comes with the accounts branch; drop the disable then.
    void signInWithProvider(GREENDESK_LOGIN_PROVIDER, redirectTo, AUTH_BASE_URL).catch(
      (error: unknown) => {
        console.error('[Greendesk] Sign-in failed:', error);
        setState('failed');
      }
    );
  };

  return (
    <div className="flex flex-col gap-sm">
      <Button
        type="button"
        variant="brand"
        size="lg"
        onClick={start}
        disabled={state === 'redirecting'}
      >
        {label}
      </Button>
      {state === 'redirecting' && (
        <p className="m-0 text-sm text-muted-foreground">{REDIRECTING}</p>
      )}
      {state === 'failed' && <p className="m-0 text-sm text-red-700 dark:text-red-300">{FAILED}</p>}
    </div>
  );
};

export const GreendeskLegalLinks = () => (
  <nav aria-label="Rechtliches" className="flex flex-wrap gap-x-md gap-y-xs text-sm">
    <Link to="/impressum" className="underline">
      Impressum
    </Link>
    <Link to="/datenschutz" className="underline">
      Datenschutz
    </Link>
    <Link to="/nutzungsbedingungen" className="underline">
      Nutzungsbedingungen
    </Link>
    <Link to="/ki-transparenz" className="underline">
      KI-Transparenz
    </Link>
    <Link to="/support" className="underline">
      Support
    </Link>
  </nav>
);
