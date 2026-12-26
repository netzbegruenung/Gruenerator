/** @jsxRuntime automatic @jsxImportSource react */
import { type MouseEvent } from 'react';
import { FaInstagram } from 'react-icons/fa6';

import { siteCopy } from '../model/copy.js';

const PRIVACY_URL = 'https://help.instagram.com/519522125107875';

export function InstagramConsent({
  username,
  loaded,
  onConsent,
  copy = siteCopy('de-DE'),
}: {
  username: string;
  loaded: boolean;
  onConsent?: (remember: boolean) => void;
  copy?: ReturnType<typeof siteCopy>;
}) {
  const src = `https://www.instagram.com/${username}/embed`;
  const title = copy.instagramProfile(username);
  const handleLoad = onConsent
    ? (event: MouseEvent<HTMLButtonElement>) => {
        const block = event.currentTarget.closest('[data-site-consent]');
        const remember = block?.querySelector<HTMLInputElement>('[data-consent-remember]');
        onConsent(remember?.checked ?? false);
      }
    : null;

  return (
    <div data-site-consent="instagram" data-embed-src={src} data-embed-title={title}>
      {loaded ? (
        <iframe
          src={src}
          title={title}
          loading="lazy"
          allow="encrypted-media"
          className="site:block site:min-h-[28rem] site:w-full site:rounded-card site:border-0 site:bg-ground"
        />
      ) : (
        <div
          data-consent-prompt=""
          data-ground="paper"
          className="site:flex site:max-w-[40rem] site:flex-col site:items-start site:gap-4 site:rounded-card site:border site:border-ink/15 site:p-6 site:sm:p-10"
        >
          <FaInstagram aria-hidden className="site:size-8 site:text-heading" />
          <h3 className="site:text-h3 site:text-heading">{copy.consentLoad}</h3>
          <p className="site:max-w-prose">{copy.consentText}</p>
          <p className="site:max-w-prose site:text-small">{copy.consentWarning}</p>
          <label className="site:flex site:min-h-11 site:cursor-pointer site:items-center site:gap-3">
            <input
              type="checkbox"
              data-consent-remember=""
              className="site:size-6 site:shrink-0 site:cursor-pointer site:accent-action"
            />
            <span>{copy.consentRemember}</span>
          </label>
          <div className="site:flex site:flex-wrap site:items-center site:gap-x-6 site:gap-y-2">
            <button
              type="button"
              data-consent-load=""
              {...(handleLoad ? { onClick: handleLoad } : {})}
              className="site:inline-flex site:min-h-11 site:cursor-pointer site:items-center site:gap-2 site:rounded-pill site:bg-action site:px-6 site:font-[700] site:text-action-ink"
            >
              <FaInstagram aria-hidden className="site:size-5" />
              {copy.consentLoad}
            </button>
            <a
              href={PRIVACY_URL}
              rel="noopener noreferrer"
              className="site:inline-flex site:min-h-11 site:items-center site:text-link site:underline site:underline-offset-4"
            >
              {copy.learnMore}
            </a>
          </div>
        </div>
      )}
      <div data-consent-target="" />
      <p className="site:mt-4">
        <a
          href={`https://www.instagram.com/${username}/`}
          className="site:inline-flex site:min-h-11 site:items-center site:text-link site:underline site:underline-offset-4 site:wrap-anywhere"
        >
          {copy.instagramOpen(username)}
        </a>
      </p>
    </div>
  );
}
