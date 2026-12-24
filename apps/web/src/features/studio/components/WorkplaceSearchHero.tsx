import { type JSX } from 'react';
import { FiSearch } from 'react-icons/fi';

import { WorkplaceHero } from '../../workplace/components/WorkplaceHero';

interface WorkplaceSearchHeroProps {
  title: string;
  /** What the field types; the page finds formats and filters its library by it. */
  search: string;
  onSearch: (next: string) => void;
  /** Enter or the button: on to the person's own content. */
  onSubmit: () => void;
}

/**
 * The head of the Workplace, built like the Projekte landing: the centred
 * question and one pill that finds a format to start and searches everything in it.
 */
export function WorkplaceSearchHero({
  title,
  search,
  onSearch,
  onSubmit,
}: WorkplaceSearchHeroProps): JSX.Element {
  return (
    <div className="w-full">
      <WorkplaceHero title={title}>
        <form
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit();
          }}
          className="mx-auto mt-10 flex w-full max-w-[760px] items-center gap-3 rounded-full border border-[#DFE8E2] bg-white py-[9px] pr-[9px] pl-[22px] shadow-[0_4px_22px_rgba(31,63,51,.07)] transition-colors focus-within:border-grey-400 max-sm:gap-2 max-sm:pl-4 dark:border-grey-700 dark:bg-grey-800 dark:focus-within:border-grey-500"
        >
          <input
            type="search"
            value={search}
            onChange={(e) => onSearch(e.target.value)}
            placeholder="Format oder Inhalt suchen …"
            aria-label="Format oder Inhalt suchen"
            className="w-full min-w-0 border-0 bg-transparent py-[9px] text-base text-[#22382E] outline-none placeholder:text-muted-brand dark:text-foreground"
          />
          <button
            type="submit"
            aria-label="Eigene Inhalte durchsuchen"
            className="touch-target flex size-[42px] flex-none cursor-pointer items-center justify-center rounded-full border-0 bg-[#4C8A6E] p-0 text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
          >
            <FiSearch aria-hidden className="size-[17px]" />
          </button>
        </form>
      </WorkplaceHero>
    </div>
  );
}
