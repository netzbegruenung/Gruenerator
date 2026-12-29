import { Skeleton } from '@gruenerator/ui';
import {
  buildNextcloudFileUrl,
  sortFoldersFirst,
  useWolkeBrowse,
  type WolkeFileItem,
} from '@gruenerator/wolke';
import { useId, useState } from 'react';
import { FiChevronDown, FiChevronRight, FiFileText, FiFolder, FiImage } from 'react-icons/fi';

import { productText } from '../../../config/product';

import { cn } from '@/utils/cn';

const MAX_ENTRIES = 5;
const IMAGE = /^\.(jpe?g|png|svg|avif|webp|gif|heic)$/i;

const ROW =
  'flex min-h-10 w-full items-center gap-2.5 rounded-lg pr-1 text-left text-[15px] no-underline outline-none hover:bg-hover-alt focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-500 max-md:min-h-11 pointer-coarse:min-h-11';
const TEXT_LINK =
  'text-sm text-primary-600 underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-primary-500 dark:text-primary-400';

function entryCount(count: number): string {
  return `${count} ${count === 1 ? 'Eintrag' : 'Einträge'}`;
}

/** „Unknown" heißt: die Wolke nennt keine Größe. Dann bleibt die Spalte leer. */
function fileSize({ sizeFormatted }: WolkeFileItem): string {
  return sizeFormatted === 'Unknown' ? '' : sizeFormatted.replace('.', ',');
}

interface WolkeFileLevelProps {
  linkId: string;
  linkUrl?: string;
  path?: string;
  label: string;
}

/** Eine Ebene; ein aufgeklappter Unterordner rendert die nächste darin. */
const WolkeFileLevel = ({ linkId, linkUrl, path = '', label }: WolkeFileLevelProps) => {
  const { data, isPending, isError, refetch } = useWolkeBrowse(linkId, path);
  const [showAll, setShowAll] = useState(false);

  if (isPending) {
    return (
      <div role="status" aria-label="Dateien werden geladen" className="flex flex-col gap-2 py-2">
        <Skeleton className="h-5 w-3/5" />
        <Skeleton className="h-5 w-2/5" />
      </div>
    );
  }
  if (isError) {
    return (
      <p role="alert" className="m-0 flex min-h-10 flex-wrap items-center gap-x-2.5 text-sm">
        Die Dateien konnten nicht geladen werden.
        <button type="button" className={cn(TEXT_LINK, 'min-h-10')} onClick={() => void refetch()}>
          Erneut versuchen
        </button>
      </p>
    );
  }
  if (data.length === 0) {
    return (
      <p className="m-0 flex min-h-10 items-center text-sm text-muted-foreground">
        Dieser Ordner ist leer.
      </p>
    );
  }

  const items = sortFoldersFirst(data);
  const shown = showAll ? items : items.slice(0, MAX_ENTRIES);
  // Dateien rücken unter die Ordnernamen, wo daneben Pfeile stehen.
  const inset = path || items.some((item) => item.isDirectory) ? 'pl-6' : '';

  return (
    <>
      <ul aria-label={label} className="m-0 list-none p-0">
        {shown.map((item) => (
          <li key={item.name}>
            {item.isDirectory ? (
              <WolkeSubfolder linkId={linkId} linkUrl={linkUrl} path={path} item={item} />
            ) : (
              <WolkeFile linkUrl={linkUrl} path={path} item={item} className={inset} />
            )}
          </li>
        ))}
      </ul>
      {shown.length < items.length && (
        <button
          type="button"
          onClick={() => setShowAll(true)}
          className={cn(ROW, inset, 'text-sm text-primary-600 dark:text-primary-400')}
        >
          Alle {items.length} anzeigen
        </button>
      )}
    </>
  );
};

const WolkeFile = ({
  linkUrl,
  path,
  item,
  className,
}: {
  linkUrl?: string;
  path: string;
  item: WolkeFileItem;
  className?: string;
}) => {
  const Icon = IMAGE.test(item.fileExtension) ? FiImage : FiFileText;
  const content = (
    <>
      <Icon
        aria-hidden
        className="size-[18px] shrink-0 text-secondary-600 dark:text-secondary-400"
      />
      <span className="min-w-0 flex-1 truncate text-foreground">{item.name}</span>
      <span className="shrink-0 text-sm text-muted-foreground">{fileSize(item)}</span>
    </>
  );
  return linkUrl ? (
    <a
      href={buildNextcloudFileUrl(linkUrl, path, item.name)}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(ROW, className)}
    >
      {content}
    </a>
  ) : (
    <div className={cn(ROW, className)}>{content}</div>
  );
};

const WolkeSubfolder = ({
  linkId,
  linkUrl,
  path,
  item,
}: {
  linkId: string;
  linkUrl?: string;
  path: string;
  item: WolkeFileItem;
}) => {
  const [open, setOpen] = useState(false);
  const contentId = useId();
  const Chevron = open ? FiChevronDown : FiChevronRight;
  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? contentId : undefined}
        onClick={() => setOpen((value) => !value)}
        className={ROW}
      >
        <Chevron aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        <FiFolder
          aria-hidden
          className="size-[18px] shrink-0 text-primary-600 dark:text-primary-400"
        />
        <span className="min-w-0 flex-1 truncate text-foreground">{item.name}</span>
        {item.itemCount != null && (
          <span className="shrink-0 text-sm text-muted-foreground">
            {entryCount(item.itemCount)}
          </span>
        )}
      </button>
      {open && (
        <div id={contentId} className="pl-[18px] md:pl-6">
          <WolkeFileLevel
            linkId={linkId}
            linkUrl={linkUrl}
            path={path ? `${path}/${item.name}` : item.name}
            label={`Dateien in ${item.name}`}
          />
        </div>
      )}
    </>
  );
};

/** Dateien einer Verbindung; geladen wird erst beim Aufklappen. */
const WolkeFiles = ({ linkId, linkUrl, label }: Omit<WolkeFileLevelProps, 'path'>) => (
  <>
    <WolkeFileLevel linkId={linkId} linkUrl={linkUrl} label={label} />
    {linkUrl && (
      <a
        href={linkUrl}
        target="_blank"
        rel="noopener noreferrer"
        className={cn(TEXT_LINK, 'inline-flex min-h-10 items-center max-md:min-h-11')}
      >
        {productText('In der Wolke öffnen')}
      </a>
    )}
  </>
);

export default WolkeFiles;
