import { type MeetingListItem } from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { useDebouncedSearch } from '@gruenerator/shared/studio-assets';
import { formatMeetingDay } from '@gruenerator/shared/utils';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { type ReactElement } from 'react';
import { Alert, Text } from 'react-native';

import { OverviewLine, OverviewList, OverviewRow, useErrorColor } from './OverviewList';

const LIST_KEY = ['meetings', 'list'] as const;
const POLL_MS = 5000;

const isProcessing = ({ status }: MeetingListItem) =>
  status === 'transcribing' || status === 'analyzing';

/** A failed evaluation: run it again from what the server still has, or put it in the bin. */
function useFailedMeeting() {
  const queryClient = useQueryClient();
  const { mutate } = useMutation({
    mutationFn: async ({ id, kind }: { id: string; kind: 'retry' | 'remove' }) => {
      const { meetings } = getContractsClient();
      const params = { id };
      const res =
        kind === 'retry' ? await meetings.retry({ params }) : await meetings.remove({ params });
      // Already gone is what the person wanted.
      const isDone = res.status < 300 || (kind === 'remove' && res.status === 404);
      if (!isDone) throw new Error(`meetings.${kind}: ${res.status}`);
    },
    onError: () => Alert.alert('Das hat nicht geklappt', 'Bitte versuch es noch einmal.'),
    onSettled: () => queryClient.invalidateQueries({ queryKey: LIST_KEY }),
  });

  const confirmDelete = ({ id, title }: MeetingListItem) =>
    Alert.alert('Meeting löschen?', `„${title}“ kommt in den Papierkorb.`, [
      { text: 'Abbrechen', style: 'cancel' },
      { text: 'Löschen', style: 'destructive', onPress: () => mutate({ id, kind: 'remove' }) },
    ]);

  return (meeting: MeetingListItem) => {
    const { id, title, error, errorStep, hasAudio } = meeting;
    const retry = { text: 'Nochmal versuchen', onPress: () => mutate({ id, kind: 'retry' }) };
    Alert.alert(
      title,
      error ?? 'Die Auswertung hat nicht geklappt.',
      [
        ...(errorStep === 'analysis' || hasAudio ? [retry] : []),
        { text: 'Löschen', style: 'destructive', onPress: () => confirmDelete(meeting) },
        { text: 'Abbrechen', style: 'cancel' },
      ],
      { cancelable: true }
    );
  };
}

/** Own and shared meetings. One meeting is the web page, in the web viewer. */
export function MeetingList({ header, term }: { header: ReactElement; term: string }) {
  const router = useRouter();
  const errorColor = useErrorColor();
  const showFailed = useFailedMeeting();
  const search = useDebouncedSearch(term);
  const { data, isPending, refetch } = useQuery({
    queryKey: [...LIST_KEY, search],
    queryFn: async () => {
      const res = await getContractsClient().meetings.list({
        query: search ? { suche: search } : {},
      });
      if (res.status !== 200) throw new Error('Meetings konnten nicht geladen werden');
      return res.body.meetings;
    },
    placeholderData: keepPreviousData,
    refetchInterval: ({ state }) => (state.data?.some(isProcessing) ? POLL_MS : false),
  });

  const row = (meeting: MeetingListItem) => {
    const { title, status, isOwner, isReviewed } = meeting;
    const day = formatMeetingDay(meeting.startedAt);
    if (isProcessing(meeting)) {
      return (
        <OverviewRow title={title}>
          <OverviewLine>{`${day} · Wird erstellt`}</OverviewLine>
        </OverviewRow>
      );
    }
    if (status === 'failed') {
      return (
        <OverviewRow
          title={title}
          onPress={isOwner ? () => showFailed(meeting) : undefined}
          hint="Zeigt, was du tun kannst"
          icon="alert-circle-outline"
        >
          <OverviewLine>
            {`${day} · `}
            <Text style={{ color: errorColor }}>Fehlgeschlagen</Text>
          </OverviewLine>
        </OverviewRow>
      );
    }
    return (
      <OverviewRow
        title={title}
        onPress={() =>
          router.push({
            pathname: '/(focused)/web-page',
            params: { path: `/meetings/${meeting.slugSuffix}`, title: meeting.title },
          })
        }
      >
        <OverviewLine>{isOwner && !isReviewed ? `${day} · Noch nicht geprüft` : day}</OverviewLine>
        {/* Only for a search: it may have found the summary, not the title. */}
        {search && meeting.preview && <OverviewLine lines={1}>{meeting.preview}</OverviewLine>}
      </OverviewRow>
    );
  };

  return (
    <OverviewList
      items={data}
      isPending={isPending}
      refetch={refetch}
      row={row}
      header={header}
      loadingLabel="Meetings werden geladen"
      errorText="Die Meetings konnten nicht geladen werden."
      emptyText={
        search
          ? 'Kein Meeting gefunden. Versuch es mit einem anderen Begriff.'
          : 'Noch keine Meetings. Aufnehmen und hochladen kannst du sie im Web und in der Mac-App.'
      }
    />
  );
}
