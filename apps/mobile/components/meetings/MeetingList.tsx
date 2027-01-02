import { type MeetingListItem } from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { useDebouncedSearch } from '@gruenerator/shared/studio-assets';
import { formatMeetingDay } from '@gruenerator/shared/utils';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useCallback } from 'react';
import { Alert, Platform, Text } from 'react-native';

import {
  forgetMeetingUpload,
  MEETING_LIST_KEY,
  type MeetingUpload,
  sendMeetingUpload,
  useMeetingUploads,
} from '../../stores/meetingUploadStore';

import {
  OverviewCard,
  OverviewLine,
  OverviewList,
  OverviewRow,
  useErrorColor,
} from './OverviewList';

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
    onSettled: () => queryClient.invalidateQueries({ queryKey: MEETING_LIST_KEY }),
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

/** Recordings that are not on the server yet, above the others. */
export function MeetingUploads() {
  const uploads = useMeetingUploads((state) => state.uploads);
  const queryClient = useQueryClient();
  const errorColor = useErrorColor();
  const showFailed = (upload: MeetingUpload) =>
    Alert.alert(
      'Nicht hochgeladen',
      upload.error ?? '',
      [
        { text: 'Nochmal versuchen', onPress: () => void sendMeetingUpload(queryClient, upload) },
        { text: 'Entfernen', style: 'destructive', onPress: () => forgetMeetingUpload(upload) },
        { text: 'Abbrechen', style: 'cancel' },
      ],
      { cancelable: true }
    );

  return uploads.map((upload) => (
    <OverviewCard key={upload.id}>
      {upload.error === null ? (
        <OverviewRow title={upload.file.name} kind="recording">
          <OverviewLine>{`Wird hochgeladen · ${upload.progress} %`}</OverviewLine>
        </OverviewRow>
      ) : (
        <OverviewRow
          title={upload.file.name}
          kind="recording"
          onPress={() => showFailed(upload)}
          hint="Zeigt, was du tun kannst"
          icon="alert-circle-outline"
        >
          <OverviewLine>
            <Text style={{ color: errorColor }}>Nicht hochgeladen</Text>
          </OverviewLine>
        </OverviewRow>
      )}
    </OverviewCard>
  ));
}

/** Own and shared meetings, searched on the server. */
export function useMeetings(term: string, enabled = true) {
  const search = useDebouncedSearch(term);
  const { data, refetch, isPending, isLoading, isError } = useQuery({
    queryKey: [...MEETING_LIST_KEY, search],
    enabled,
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
  const reload = useCallback(() => (enabled ? refetch() : Promise.resolve()), [enabled, refetch]);
  return { items: data, search, isPending, isLoading, isError, refetch: reload };
}

/** One meeting is the web page, in the web viewer. */
export function MeetingRow({
  meeting,
  search,
  isMixed,
}: {
  meeting: MeetingListItem;
  search: string;
  isMixed?: boolean;
}) {
  const router = useRouter();
  const errorColor = useErrorColor();
  const showFailed = useFailedMeeting();
  const { title, status, isOwner, isReviewed } = meeting;
  const day = formatMeetingDay(meeting.startedAt);
  if (isProcessing(meeting)) {
    return (
      <OverviewRow title={title} kind="recording" isMixed={isMixed}>
        <OverviewLine>{`${day} · Wird erstellt`}</OverviewLine>
      </OverviewRow>
    );
  }
  if (status === 'failed') {
    return (
      <OverviewRow
        title={title}
        kind="recording"
        isMixed={isMixed}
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
      kind="recording"
      isMixed={isMixed}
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
}

const EMPTY = `Noch keine Meetings. Tippe auf +, um eine Aufnahme hochzuladen. ${
  Platform.OS === 'ios'
    ? 'Eine Sprachmemo sicherst du vorher über „Teilen“ in „Dateien“.'
    : 'Zum Beispiel aus der Diktiergerät-App deines Handys.'
}`;

export function MeetingList({ isSection, term }: { isSection?: boolean; term: string }) {
  const { items, search, isPending, refetch } = useMeetings(term);
  const uploads = useMeetingUploads((state) => state.uploads);
  const hasUploads = !search && uploads.length > 0;
  return (
    <OverviewList
      items={items}
      isPending={isPending}
      refetch={refetch}
      row={(meeting) => <MeetingRow meeting={meeting} search={search} />}
      section={isSection ? 'Aufnahmen' : undefined}
      pending={hasUploads && <MeetingUploads />}
      loadingLabel="Meetings werden geladen"
      errorText="Die Meetings konnten nicht geladen werden."
      emptyText={
        search
          ? 'Kein Meeting gefunden. Versuch es mit einem anderen Begriff.'
          : uploads.length > 0 && !isSection
            ? ''
            : EMPTY
      }
    />
  );
}
