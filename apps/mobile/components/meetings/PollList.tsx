import { SCHEDULE_POLL_COPY } from '@gruenerator/contracts';
import { type SchedulePollListItem } from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { useAuth } from '@gruenerator/shared/hooks';
import { formatPollDay, pollTime } from '@gruenerator/shared/utils';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useCallback } from 'react';

import { EntryLine } from '../common/EntryCard';

import { OverviewList } from './OverviewList';
import { TermineCard } from './TermineCard';

export const POLL_LIST_KEY = ['schedule-polls', 'list'] as const;

type DateLocale = 'de-DE' | 'de-AT';

/** The one thing to know: the date once it is set, before that how many answered or who asks. */
function summary(
  { chosen, status, isOwner, ownerName, answerCount }: SchedulePollListItem,
  locale: DateLocale
) {
  if (chosen) return `${formatPollDay(chosen.day, locale, 'short')}, ${pollTime(chosen)}`;
  const answers =
    answerCount === 0
      ? 'Noch keine Antworten'
      : answerCount === 1
        ? '1 Antwort'
        : `${answerCount} Antworten`;
  const who = isOwner ? answers : `Von ${ownerName}`;
  return status === 'closed' ? `Beendet · ${who}` : who;
}

/** Own and answered polls, those with the term in their title. */
export function usePolls(term: string, enabled = true) {
  const needle = term.trim().toLocaleLowerCase('de');
  const { data, refetch, isPending, isLoading, isError } = useQuery({
    queryKey: POLL_LIST_KEY,
    enabled,
    queryFn: async () => {
      const res = await getContractsClient().schedulePolls.list();
      if (res.status !== 200) throw new Error('Umfragen konnten nicht geladen werden');
      return res.body.polls;
    },
  });
  const reload = useCallback(() => (enabled ? refetch() : Promise.resolve()), [enabled, refetch]);
  return {
    items: data?.filter(({ title }) => title.toLocaleLowerCase('de').includes(needle)),
    isPending,
    isLoading,
    isError,
    refetch: reload,
  };
}

/** A poll itself and the form are the web pages, in the web viewer. */
export function PollRow({ poll, isMixed }: { poll: SchedulePollListItem; isMixed?: boolean }) {
  const router = useRouter();
  const { locale } = useAuth();
  const { title, shareToken } = poll;
  return (
    <TermineCard
      title={title}
      kind="poll"
      isMixed={isMixed}
      onPress={() =>
        router.push({
          pathname: '/(focused)/web-page',
          params: { path: `/termine/${shareToken}`, title },
        })
      }
    >
      <EntryLine>{summary(poll, locale === 'de-AT' ? 'de-AT' : 'de-DE')}</EntryLine>
    </TermineCard>
  );
}

export function PollList({ isSection }: { isSection?: boolean }) {
  const { items, isPending, refetch } = usePolls('');
  return (
    <OverviewList
      items={items}
      isPending={isPending}
      refetch={refetch}
      row={(poll) => <PollRow poll={poll} />}
      section={isSection ? SCHEDULE_POLL_COPY.plural : undefined}
      loadingLabel="Umfragen werden geladen"
      errorText="Die Umfragen konnten nicht geladen werden."
      emptyText="Noch keine Umfragen. Schlag ein paar Termine vor und schick den Link herum."
    />
  );
}
