import { type JSX } from 'react';
import { FiSearch } from 'react-icons/fi';

import { WorkplaceHero } from '../../workplace/components/WorkplaceHero';

interface WorkplaceSearchHeroProps {
  title: string;
  /** What the field types; the page filters its library by it. */
  search: string;
  onSearch: (next: string) => void;
}

/**
 * The head of the Workplace, built like the Projekte landing: the centred
 * question and one pill that searches everything in it.
 */
export function WorkplaceSearchHero({
  title,
  search,
  onSearch,
}: WorkplaceSearchHeroProps): JSX.Element {
  return (
    <div className="w-full">
      <WorkplaceHero title={title}>
        <label className="mx-auto mt-10 flex w-full max-w-[760px] items-center gap-3 rounded-full border border-[#DFE8E2] bg-white py-[9px] pr-[9px] pl-[22px] shadow-[0_4px_22px_rgba(31,63,51,.07)] transition-colors focus-within:border-grey-400 max-sm:gap-2 max-sm:pl-4 dark:border-grey-700 dark:bg-grey-800 dark:focus-within:border-grey-500">
          <input
            type="search"
            value={search}
            onChange={(e) => onSearch(e.target.value)}
            placeholder="Workplace durchsuchen …"
            aria-label="Workplace durchsuchen"
            className="w-full min-w-0 border-0 bg-transparent py-[9px] text-base text-[#22382E] outline-none placeholder:text-muted-brand dark:text-foreground"
          />
          <span
            aria-hidden
            className="flex size-[42px] flex-none items-center justify-center rounded-full bg-[#4C8A6E] text-white"
          >
            <FiSearch className="size-[17px]" />
          </span>
        </label>
      </WorkplaceHero>
    </div>
  );
}
