import { type ReactNode } from 'react';
import { FiChevronRight } from 'react-icons/fi';

/** The frame around a list of settings rows. */
export const CARD =
  'm-0 list-none overflow-hidden rounded-[14px] bg-white p-0 shadow-[inset_0_0_0_1px_var(--color-grey-200)] dark:bg-grey-900 dark:shadow-[inset_0_0_0_1px_var(--color-grey-700)]';

/** A row that opens its subview: the name, what it is for or how it stands, and a chevron. */
export function Row({
  title,
  detail,
  status,
  onClick,
}: {
  title: string;
  detail?: string;
  status?: ReactNode;
  onClick: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        className="flex min-h-[60px] w-full items-center gap-3 px-4 py-2 text-left hover:bg-grey-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-600 dark:hover:bg-grey-800"
      >
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-foreground">{title}</span>
          {detail && (
            <span className="block truncate text-sm text-grey-600 dark:text-grey-400">
              {detail}
            </span>
          )}
        </span>
        {status && <span className="flex shrink-0 items-center gap-1.5 text-sm">{status}</span>}
        <FiChevronRight aria-hidden="true" className="size-5 shrink-0 text-grey-500" />
      </button>
    </li>
  );
}
