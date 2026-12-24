import { type ReactNode } from 'react';

import { getSettingsEntry, isSettingsRowOffered } from '../settingsCatalog';

interface SettingsRowLayoutProps {
  title: string;
  description?: string;
  /** Catalog id the search scrolls to. */
  id?: string;
  children: ReactNode;
}

interface SettingsRowProps {
  /** Catalog id, e.g. "allgemein.aussehen" — supplies title and description. */
  id: string;
  children: ReactNode;
}

// Label + description on the left, control on the right. Borderless — parents
// separate consecutive rows with a subtle divider (divide-y), not cards.
// The wording comes from settingsCatalog.ts so the settings surface stays
// enumerable (consistent labels, and the docs can embed the real list).
export const SettingsRowLayout = ({ id, title, description, children }: SettingsRowLayoutProps) => {
  return (
    <div
      data-settings-id={id}
      className="flex min-h-14 scroll-mt-4 flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3.5"
    >
      <div className="min-w-0 flex-1 basis-44">
        <p className="m-0 text-sm font-medium text-foreground">{title}</p>
        {description && (
          <p className="m-0 mt-0.5 text-xs text-grey-500 dark:text-grey-400">{description}</p>
        )}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
};

const SettingsRow = ({ id, children }: SettingsRowProps) => {
  if (!isSettingsRowOffered(id)) return null;
  const { title, description } = getSettingsEntry(id);
  return (
    <SettingsRowLayout id={id} title={title} description={description}>
      {children}
    </SettingsRowLayout>
  );
};

export default SettingsRow;
