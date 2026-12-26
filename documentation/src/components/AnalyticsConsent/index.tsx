import { useEffect, useState, type ReactNode } from 'react';
import styles from './styles.module.css';

const SCRIPT_URL = 'https://umami-f0s4w04kg4oww8cg44ssg4w8.moritz-waechter.de/script.js';
const WEBSITE_ID = '455e80c4-5f3e-4649-af00-6b24adedece9';
const PRIVACY_URL = 'https://gruenerator.eu/datenschutz#webanalyse';

// Same key name as the main app, but its own decision: localStorage is per origin.
const STORAGE_KEY = 'analyticsConsent';

/** `null` = not decided yet. */
type Consent = boolean | null;

function readConsent(): Consent {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored === null ? null : stored === 'true';
  } catch {
    // Storage blocked: a decision could not be kept, so never ask and never track.
    return false;
  }
}

function loadUmami(): void {
  if (document.querySelector(`script[src="${SCRIPT_URL}"]`)) return;
  const script = document.createElement('script');
  script.src = SCRIPT_URL;
  script.dataset.websiteId = WEBSITE_ID;
  // Local and preview builds must not count as visits.
  script.dataset.domains = 'doku.gruenerator.eu';
  // The query string can carry what someone typed into the search.
  script.dataset.excludeSearch = 'true';
  document.head.appendChild(script);
}

/**
 * Umami for the docs, loaded only after consent (§ 25 TDDDG): a notice until the
 * visitor decides, and a footer switch to change the decision later. The tracker
 * follows client-side navigation on its own.
 */
export default function AnalyticsConsent(): ReactNode {
  const [consent, setConsent] = useState<Consent>(null);
  // Stays false on the server, and in the desktop app's iframe (src/embedded.ts),
  // where the privacy policy rules analytics out.
  const [available, setAvailable] = useState(false);

  useEffect(() => {
    if (window.parent !== window) return;
    const stored = readConsent();
    setConsent(stored);
    setAvailable(true);
    if (stored) loadUmami();
  }, []);

  if (!available) return null;

  const decide = (granted: boolean) => {
    try {
      localStorage.setItem(STORAGE_KEY, String(granted));
    } catch {
      // Not storable: close the notice and count it as a refusal, as in readConsent().
      setConsent(false);
      return;
    }
    if (consent && !granted) {
      // A running tracker cannot be unloaded.
      window.location.reload();
      return;
    }
    setConsent(granted);
    if (granted) loadUmami();
  };

  if (consent === null) {
    return (
      <section className={styles.banner} aria-label="Reichweitenmessung">
        <p>
          Dürfen wir anonym messen, welche Seiten der Doku gelesen werden? Das hilft uns, sie zu
          verbessern. <a href={PRIVACY_URL}>Mehr erfahren</a>
        </p>
        <div className={styles.actions}>
          <button type="button" onClick={() => decide(false)}>
            Ablehnen
          </button>
          <button type="button" onClick={() => decide(true)}>
            Erlauben
          </button>
        </div>
      </section>
    );
  }

  return (
    <div className={styles.setting}>
      <label>
        <input
          type="checkbox"
          checked={consent}
          onChange={(event) => decide(event.target.checked)}
        />{' '}
        Anonyme Reichweitenmessung erlauben
      </label>
      <a href={PRIVACY_URL}>Datenschutz</a>
    </div>
  );
}
