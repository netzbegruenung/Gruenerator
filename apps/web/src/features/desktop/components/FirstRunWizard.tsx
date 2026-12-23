import { useState } from 'react';
import { PiDesktop, PiMoon, PiSun } from 'react-icons/pi';

import useDarkMode, { type ThemePreference } from '../../../components/hooks/useDarkMode';
import DesktopTitlebar from '../../../components/layout/DesktopTitlebar/DesktopTitlebar';
import { getIcon } from '../../../config/icons';
import { cn } from '../../../utils/cn';

import type { IconType } from 'react-icons';

// The wizard is the first screen before /login and shares its look.
import '../../auth/pages/login-page-sunrise.css';

interface FirstRunWizardProps {
  onComplete: () => void;
}

const STEPS = [
  { id: 'welcome', headline: 'Willkommen beim Grünerator' },
  { id: 'features', headline: 'Das kannst du mit dem Grünerator machen' },
  { id: 'theme', headline: 'Wähle dein Design' },
] as const;

// Same promises as the public start page (Startseite/Home.tsx).
const FEATURES = [
  {
    icon: getIcon('navigation', 'texte'),
    title: 'Erstelle Grüne Texte',
    description: 'Pressemitteilungen, Social Media Posts und mehr: Beschreibe, was du brauchst.',
  },
  {
    icon: getIcon('navigation', 'docs'),
    title: 'Schreibe Dokumente gemeinsam',
    description: 'Anträge und Protokolle im gemeinsamen Editor, mit KI-Unterstützung.',
  },
  {
    icon: getIcon('navigation', 'notebooks'),
    title: 'Recherchiere in Grünen Quellen',
    description: 'Antworten aus Programmen und Anträgen, mit Quellenangaben.',
  },
  {
    icon: getIcon('ui', 'video'),
    title: 'Generiere Untertitel für Reels',
    description: 'Automatische Untertitel machen deine Videos zugänglicher.',
  },
];

const THEMES: { value: ThemePreference; label: string; icon: IconType }[] = [
  { value: 'light', label: 'Hell', icon: PiSun },
  { value: 'dark', label: 'Dunkel', icon: PiMoon },
  { value: 'system', label: 'System', icon: PiDesktop },
];

/** Introduces the desktop app on its first start; the login page follows it. */
export function FirstRunWizard({ onComplete }: FirstRunWizardProps) {
  const [step, setStep] = useState(0);
  const [, , theme, , setTheme] = useDarkMode();
  const { id, headline } = STEPS[step];
  const isLast = step === STEPS.length - 1;

  return (
    <>
      <div className="lp-page-sunrise" aria-hidden="true" />
      <DesktopTitlebar tabs={false} />

      <main className="lp-hero">
        <div className="lp-topbar">
          <img
            src="/images/gruenerator_logo_gruen.svg"
            alt="Grünerator"
            className="lp-logo lp-logo-light"
          />
          <img
            src="/images/gruenerator_logo_weiss.svg"
            alt="Grünerator"
            aria-hidden="true"
            className="lp-logo lp-logo-dark"
          />
        </div>

        <h1 className="lp-headline">{headline}</h1>

        {id === 'welcome' && (
          <div className="mb-xl">
            <p className="lp-hint">Die Grüne KI, exklusiv für Grüne Mitglieder.</p>
          </div>
        )}

        {id === 'features' && (
          <ul className="m-0 mb-xl grid w-full max-w-[760px] list-none grid-cols-2 gap-md p-0 text-left">
            {FEATURES.map(({ icon: Icon, title, description }) => (
              <li
                key={title}
                className="flex gap-md rounded-2xl bg-background p-md shadow-[0_6px_20px_rgba(0,0,0,0.08)] dark:bg-background-alt"
              >
                {Icon && (
                  <Icon
                    className="mt-0.5 size-6 shrink-0 text-primary-600 dark:text-primary-400"
                    aria-hidden="true"
                  />
                )}
                <div>
                  <h2 className="m-0 mb-1 text-base font-bold text-foreground-heading">{title}</h2>
                  <p className="lp-hint">{description}</p>
                </div>
              </li>
            ))}
          </ul>
        )}

        {id === 'theme' && (
          <div className="mb-xl flex flex-col items-center gap-md">
            <div className="lp-cta-row" role="group" aria-label="Design">
              {THEMES.map(({ value, label, icon: Icon }) => (
                <button
                  key={value}
                  type="button"
                  className={cn(
                    'lp-provider',
                    theme === value && 'outline-2 outline-offset-2 outline-primary-500'
                  )}
                  aria-pressed={theme === value}
                  onClick={() => setTheme(value)}
                >
                  <Icon aria-hidden="true" /> {label}
                </button>
              ))}
            </div>
            <p className="lp-hint">Du kannst das später in den Einstellungen ändern.</p>
          </div>
        )}

        <div className="lp-cta">
          <button
            type="button"
            className="lp-login"
            onClick={() => (isLast ? onComplete() : setStep(step + 1))}
          >
            {isLast ? 'Zur Anmeldung' : 'Weiter'}
          </button>
          {step > 0 && (
            <button type="button" className="lp-provider-toggle" onClick={() => setStep(step - 1)}>
              Zurück
            </button>
          )}
          <p className="lp-hint">
            Schritt {step + 1} von {STEPS.length}
          </p>
        </div>
      </main>
    </>
  );
}

export default FirstRunWizard;
