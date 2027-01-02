import { type FriendLvPostsResponse, type MonitorLocale } from '@gruenerator/contracts';
import { shortDay } from '@gruenerator/shared/agents';
import { cn } from '@gruenerator/ui';
import { ImageOff } from 'lucide-react';
import { useId, useState } from 'react';

import { CARD_TITLE } from './friendStyles';

import { DASH_FOCUS, DASH_MUTED } from '@/components/dashboard/dashboardStyles';
import { CardToggle } from '@/features/monitor/briefing/BriefingCard';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '/api';

export const LV_POSTS_TITLE = 'Zuletzt aus den Landesverbänden';

/** Zugeklappt eine Reihe, offen alle Landesverbände. */
const COLLAPSED = 3;

type Post = FriendLvPostsResponse['posts'][number];

/** Das Sharepic ist die Hauptsache, der Text steht klein darunter. */
function PostTile({ post, locale }: { post: Post; locale: MonitorLocale }) {
  const [broken, setBroken] = useState(false);
  const meta = [
    post.landesverband,
    post.publishedAt && shortDay(post.publishedAt.slice(0, 10), locale),
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <li className="w-[240px] shrink-0 snap-start @min-[640px]/friend:w-auto">
      <a
        href={post.url}
        target="_blank"
        rel="noopener noreferrer"
        className={cn(
          'flex flex-col gap-2.5 rounded-xl leading-[1.4] text-inherit no-underline hover:underline',
          DASH_FOCUS
        )}
      >
        {post.imagePath && !broken ? (
          // Titelbilder von Videos sind höher als 4:5; ihre Überschrift steht oben.
          // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- onError ersetzt ein abgeräumtes Bild, keine Bedienung
          <img
            src={`${API_BASE_URL}${post.imagePath}`}
            alt=""
            loading="lazy"
            onError={() => setBroken(true)}
            className="aspect-4/5 w-full rounded-xl object-cover object-top"
          />
        ) : (
          <span
            aria-hidden
            className="flex aspect-4/5 w-full items-center justify-center rounded-xl bg-(--dash-mg-tint)"
          >
            <ImageOff className={cn('size-7', DASH_MUTED)} />
          </span>
        )}
        <span className="min-w-0 [overflow-wrap:anywhere]">
          <span className="line-clamp-2">{post.caption}</span>
          <span className={cn('block text-sm', DASH_MUTED)}>{meta}</span>
        </span>
      </a>
    </li>
  );
}

/** Solis große Karte: von jedem Landesverband der neueste Instagram-Post. */
export function FriendLvPostsCard({
  data: { posts },
  locale,
  open,
  onToggle,
}: {
  data: FriendLvPostsResponse;
  locale: MonitorLocale;
  open: boolean;
  onToggle: () => void;
}) {
  const bodyId = useId();

  return (
    <>
      {posts.length > COLLAPSED ? (
        <h3 className="m-0 [font-family:inherit]">
          <CardToggle open={open} onToggle={onToggle} bodyId={bodyId}>
            {LV_POSTS_TITLE}
          </CardToggle>
        </h3>
      ) : (
        <h3 className={CARD_TITLE}>{LV_POSTS_TITLE}</h3>
      )}
      <ul
        id={bodyId}
        className="-m-1 flex list-none snap-x scroll-px-1 gap-x-4 gap-y-6 overflow-x-auto p-1 @min-[640px]/friend:grid @min-[640px]/friend:grid-cols-3"
      >
        {(open ? posts : posts.slice(0, COLLAPSED)).map((post) => (
          <PostTile key={post.id} post={post} locale={locale} />
        ))}
      </ul>
    </>
  );
}
