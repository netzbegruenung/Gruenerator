import { type ReactNode } from 'react';

import { cn } from '@/utils/cn';

interface SettingsSectionProps {
  title: string;
  /** 20px heading, for tabs that group several independent areas. */
  large?: boolean;
  description?: ReactNode;
  /** Right side of the heading line, e.g. a count or a button. */
  aside?: ReactNode;
  children: ReactNode;
}

// One heading, an optional description and the rows underneath, separated by
// hairlines. Sections replace the old cards.
const SettingsSection = ({
  title,
  large = false,
  description,
  aside,
  children,
}: SettingsSectionProps) => {
  return (
    <div className="flex flex-col">
      <div className="flex items-baseline gap-sm pb-1">
        <h2
          className={cn(
            'm-0 font-[Raleway] font-semibold text-foreground-heading',
            large ? 'text-xl' : 'text-[15px]'
          )}
        >
          {title}
        </h2>
        {aside && <div className="ml-auto flex items-center gap-xs">{aside}</div>}
      </div>
      {description && (
        <p className="m-0 mb-1.5 mt-0.5 max-w-[64ch] text-[13px] text-grey-600 dark:text-grey-400">
          {description}
        </p>
      )}
      <div className="divide-y divide-grey-200 dark:divide-grey-800">{children}</div>
    </div>
  );
};

export default SettingsSection;
