import { ArrowLeft } from 'lucide-react';
import { type ReactNode, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';

import { useSettingsDialogStore } from '../../settingsDialogStore';

interface PrivacySubViewProps {
  title: string;
  description?: ReactNode;
  onBack: () => void;
  children: ReactNode;
}

/**
 * Frame of a "Verwalten" view inside the Datenschutz tab: back link, heading,
 * list. Focus moves to the heading on open so a screen reader announces where
 * the person landed; the tab puts it back on the "Verwalten" button on return.
 */
export const PrivacySubView = ({ title, description, onBack, children }: PrivacySubViewProps) => {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <div className="flex flex-col gap-3">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex w-fit items-center gap-1.5 rounded-md text-sm text-grey-600 hover:text-foreground dark:text-grey-400"
      >
        <ArrowLeft aria-hidden="true" className="h-4 w-4" />
        Datenschutz
      </button>
      <h2
        ref={headingRef}
        tabIndex={-1}
        className="m-0 font-[Raleway] text-[15px] font-semibold text-foreground-heading outline-none"
      >
        {title}
      </h2>
      {description && (
        <div className="m-0 max-w-[64ch] text-[13px] text-grey-600 dark:text-grey-400">
          {description}
        </div>
      )}
      {children}
    </div>
  );
};

/** A link out of the settings dialog: closes it, then navigates. */
export const DialogLink = ({
  to,
  children,
  className = 'underline',
}: {
  to: string;
  children: ReactNode;
  className?: string;
}) => (
  // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- Link ist auf 'a' gemappt, jsx-a11y prüft dabei nur href statt to; die Navigation ist tastaturzugänglich, onClick schließt nur den Dialog
  <Link to={to} className={className} onClick={() => useSettingsDialogStore.getState().close()}>
    {children}
  </Link>
);

export function formatDay(iso: string | null): string | null {
  if (!iso) return null;
  return new Date(iso).toLocaleDateString('de-DE', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}
