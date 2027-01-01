import { type FriendLvPostsResponse, type MonitorLocale } from '@gruenerator/contracts';
import { cn } from '@gruenerator/ui';

import { TEXT_BUTTON } from './friendStyles';
import { shortDay } from './friendTime';

import { DASH_FOCUS, DASH_MUTED } from '@/components/dashboard/dashboardStyles';
import { BriefingCard, type BriefingCardState } from '@/features/monitor/briefing/BriefingCard';
import { useSettingsDialogStore } from '@/features/settings/settingsDialogStore';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '/api';

type Post = FriendLvPostsResponse['posts'][number];

function PostRow({ post, open, locale }: { post: Post; open: boolean; locale: MonitorLocale }) {
  const meta = [
    post.publishedAt ? shortDay(post.publishedAt.slice(0, 10), locale) : null,
    post.account && `@${post.account}`,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <li className="min-w-0 flex-[1_1_260px]">
      <a
        href={post.url}
        target="_blank"
        rel="noopener noreferrer"
        className={cn(
          'flex gap-3 rounded-md leading-[1.4] text-inherit no-underline hover:underline',
          DASH_FOCUS
        )}
      >
        {post.imagePath && (
          // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- onError blendet ein abgeräumtes Bild aus, keine Bedienung
          <img
            src={`${API_BASE_URL}${post.imagePath}`}
            alt=""
            loading="lazy"
            onError={(event) => {
              event.currentTarget.hidden = true;
            }}
            className="size-16 shrink-0 rounded-lg object-cover"
          />
        )}
        <span className="min-w-0 [overflow-wrap:anywhere]">
          <span className={cn(!open && 'line-clamp-2')}>{post.caption}</span>
          <span className={cn('block text-sm', DASH_MUTED)}>{meta}</span>
        </span>
      </a>
    </li>
  );
}

/** Die neuesten Instagram-Posts des eigenen Landesverbands in Solis Bereich. */
export function FriendLvPostsCard({
  state,
  data,
  onRetry,
  locale,
}: {
  state: BriefingCardState;
  /** `null`: Die Posts ließen sich nicht laden. */
  data: FriendLvPostsResponse | null;
  onRetry: () => void;
  locale: MonitorLocale;
}) {
  const openSettings = useSettingsDialogStore((s) => s.openSettings);
  return (
    <BriefingCard state={state} title="Zuletzt aus deinem Landesverband">
      {!data ? (
        <p className="m-0">
          Die Posts ließen sich gerade nicht laden.{' '}
          <button type="button" className={TEXT_BUTTON} onClick={onRetry}>
            Erneut versuchen
          </button>
        </p>
      ) : data.status === 'unset' ? (
        <div className="flex flex-col items-start gap-1">
          <p className={cn('m-0', DASH_MUTED)}>
            Wähle deinen Landesverband, dann stehen hier seine neuesten Posts.
          </p>
          <button type="button" className={TEXT_BUTTON} onClick={() => openSettings('friends')}>
            Landesverband wählen
          </button>
        </div>
      ) : (
        <ul className="m-0 flex list-none flex-wrap gap-x-6 gap-y-3.5 p-0">
          {data.posts.map((post) => (
            <PostRow key={post.id} post={post} open={state.open} locale={locale} />
          ))}
        </ul>
      )}
    </BriefingCard>
  );
}
