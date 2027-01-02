import { type SchedulePollListItem } from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { useAuth } from '@gruenerator/shared/hooks';
import { formatPollDay, pollTime } from '@gruenerator/shared/utils';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';

import { OverviewLine, OverviewList, OverviewRow } from './OverviewList';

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

/** Own and answered polls. A poll itself and the form are the web pages, in the web viewer. */
export function PollList({ section, term = '' }: { section?: string; term?: string }) {
  const needle = term.trim().toLocaleLowerCase('de');
  const router = useRouter();
  const { locale } = useAuth();
  const dateLocale = locale === 'de-AT' ? 'de-AT' : 'de-DE';
  const { data, isPending, refetch } = useQuery({
    queryKey: POLL_LIST_KEY,
    queryFn: async () => {
      const res = await getContractsClient().schedulePolls.list();
      if (res.status !== 200) throw new Error('Grudels konnten nicht geladen werden');
      return res.body.polls;
    },
  });

  const row = (item: SchedulePollListItem) => {
    return (
      <OverviewRow
        title={item.title}
        onPress={() =>
          router.push({
            pathname: '/(focused)/web-page',
            params: { path: `/termine/${item.shareToken}`, title: item.title },
          })
        }
      >
        <OverviewLine>{summary(item, dateLocale)}</OverviewLine>
      </OverviewRow>
    );
  };

  return (
    <OverviewList
      items={data?.filter(({ title }) => title.toLocaleLowerCase('de').includes(needle))}
      isPending={isPending}
      refetch={refetch}
      row={row}
      section={section}
      showAll={needle !== ''}
      loadingLabel="Grudels werden geladen"
      errorText="Die Grudels konnten nicht geladen werden."
      emptyText={
        needle
          ? 'Kein Grudel gefunden.'
          : 'Noch keine Grudels. Schlag ein paar Termine vor und schick den Link herum.'
      }
    />
  );
}
