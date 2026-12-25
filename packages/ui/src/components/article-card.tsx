import { ExternalLink } from 'lucide-react';
import type * as React from 'react';

import { cn } from '../lib/cn';

interface ArticleCardProps {
  url: string;
  title: React.ReactNode;
  excerpt?: React.ReactNode;
  source: string;
  publishedAt?: string | null;
  className?: string;
}

function formatTime(dateStr: string): string {
  const d = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - d.getTime();
  const diffH = Math.floor(diffMs / (1000 * 60 * 60));

  if (diffH < 1) return 'gerade eben';
  if (diffH < 24) return `vor ${diffH}h`;
  return d.toLocaleDateString('de-DE', { day: 'numeric', month: 'short' });
}

function ArticleCard({ url, title, excerpt, source, publishedAt, className }: ArticleCardProps) {
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        'group flex flex-col gap-xs p-md rounded-lg',
        'bg-background border border-grey-200 dark:border-grey-700',
        'transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md hover:border-grey-300 dark:hover:border-grey-600',
        'no-underline',
        className
      )}
    >
      <div className="flex items-center justify-between gap-xs">
        <span className="text-xs font-semibold uppercase tracking-wide text-primary-600 dark:text-primary-400 truncate">
          {source}
        </span>
        <div className="flex items-center gap-xs shrink-0">
          <ExternalLink className="h-3 w-3 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
        </div>
      </div>

      <p className="text-sm font-medium leading-snug text-foreground-heading m-0 line-clamp-3">
        {title}
      </p>

      {excerpt && (
        <p className="text-xs text-muted-foreground leading-relaxed m-0 line-clamp-2">{excerpt}</p>
      )}

      {publishedAt && (
        <span className="text-[11px] text-grey-400 mt-auto pt-xs">{formatTime(publishedAt)}</span>
      )}
    </a>
  );
}

export { ArticleCard, type ArticleCardProps };
