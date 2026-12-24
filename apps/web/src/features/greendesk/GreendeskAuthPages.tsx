import { type ReactNode } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';

import { ProductWordmark } from '../../components/common/ProductWordmark';
import { useAuthBootstrap } from '../../hooks/useAuthBootstrapped';
import { getIntendedRedirect } from '../../utils/authRedirect';
import { homePath } from '../../utils/startpage';

import { GreendeskAuthButton, GreendeskLegalLinks } from './GreendeskAuthActions';

/** Why the sign-up was refused: the codes the API puts into `/login?error=`. */
const REFUSALS: Readonly<Record<string, string>> = {
  not_invited: 'Greendesk ist noch in der Testphase. Deine Adresse ist nicht freigeschaltet.',
  unverified: 'Bitte bestätige zuerst deine E-Mail-Adresse.',
};

const Screen = ({ heading, children }: { heading: string; children: ReactNode }) => (
  <div className="flex min-h-dvh flex-col gap-lg bg-background px-6 py-8 sm:px-12">
    <ProductWordmark />
    <main className="mx-auto flex w-full max-w-[24rem] flex-1 flex-col justify-center gap-md">
      <h1 className="m-0 text-3xl font-bold text-foreground-heading">{heading}</h1>
      {children}
    </main>
    <GreendeskLegalLinks />
  </div>
);

/** Keeps the invite target (`/join-group/abc`) when switching between the two pages. */
const withTarget = (path: string, redirectTo: string) =>
  redirectTo === homePath() ? path : `${path}?redirectTo=${encodeURIComponent(redirectTo)}`;

interface GreendeskLoginPageProps {
  /** Shown in place of a page that needs an account: come back to that page. */
  mode?: 'standalone' | 'required';
}

export const GreendeskLoginPage = ({ mode = 'standalone' }: GreendeskLoginPageProps) => {
  const location = useLocation();
  const { isAuthenticated } = useAuthBootstrap();
  const redirectTo =
    mode === 'required'
      ? location.pathname + location.search
      : getIntendedRedirect(location, homePath());
  const refusal = REFUSALS[new URLSearchParams(location.search).get('error') ?? ''];

  if (mode === 'standalone' && isAuthenticated) return <Navigate to={redirectTo} replace />;

  return (
    <Screen heading="Anmelden">
      {refusal && (
        <p role="alert" className="m-0 rounded-md border border-red-700 p-md dark:border-red-300">
          {refusal}
        </p>
      )}
      <GreendeskAuthButton label="Anmelden" redirectTo={redirectTo} />
      <p className="m-0 text-sm">
        Noch kein Konto?{' '}
        <Link to={withTarget('/register', redirectTo)} className="underline">
          Konto erstellen
        </Link>
      </p>
    </Screen>
  );
};

export const GreendeskRegistrationPage = () => {
  const location = useLocation();
  const { isAuthenticated } = useAuthBootstrap();
  const redirectTo = getIntendedRedirect(location, homePath());

  if (isAuthenticated) return <Navigate to={redirectTo} replace />;

  return (
    <Screen heading="Konto erstellen">
      <p className="m-0">Auf der nächsten Seite wählst du „Registrieren“.</p>
      <GreendeskAuthButton label="Konto erstellen" redirectTo={redirectTo} />
      <p className="m-0 text-sm">
        Schon ein Konto?{' '}
        <Link to={withTarget('/login', redirectTo)} className="underline">
          Hier anmelden
        </Link>
      </p>
    </Screen>
  );
};
