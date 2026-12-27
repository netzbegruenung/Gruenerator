import { calendarFeedSourceSchema, type CalendarFeedSource } from '@gruenerator/contracts';
import { ApiError, getContractsClient } from '@gruenerator/shared/api';
import {
  Checkbox,
  Dialog,
  DialogFrame,
  useAnnouncement,
  useConfirm,
  WidgetNote,
} from '@gruenerator/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { downloadBlob } from '../../../utils/downloadFile';
import { copyToClipboard } from '../../../utils/shareUtils';
import { plainButton, primaryButton } from '../components/buttons';
import { ErrorText } from '../components/ErrorText';
import { textField } from '../components/fields';
import { failure, messageOf, SILENT } from '../useMeetings';

import { SOURCES, useMayReadSource } from './sources';

/** Recordings are only ever handed out when they are asked for. */
const DEFAULT_KINDS: CalendarFeedSource[] = ['poll', 'card', 'event'];
const RECORDINGS_NOTE_ID = 'calendar-recordings-note';
/** Where a dialog says what goes with the appointments. */
const EVENTS_NOTE_ID = 'calendar-events-note';
const EVENTS_NOTE = 'Notizen und Orte der Termine gehen mit.';
const NOTE_OF: Partial<Record<CalendarFeedSource, string>> = {
  recording: RECORDINGS_NOTE_ID,
  event: EVENTS_NOTE_ID,
};

/** A file that was fetched but not saved; its own message says why. */
class SaveError extends Error {}

function Kinds({
  chosen,
  onChange,
}: {
  chosen: CalendarFeedSource[];
  onChange: (kinds: CalendarFeedSource[]) => void;
}) {
  const mayRead = useMayReadSource();
  return (
    <fieldset className="m-0 flex flex-col border-none p-0">
      <legend className="p-0 font-bold">Was soll darin stehen?</legend>
      {calendarFeedSourceSchema.options.filter(mayRead).map((kind) => (
        <label key={kind} className="flex min-h-11 cursor-pointer items-center gap-2.5">
          <Checkbox
            checked={chosen.includes(kind)}
            onCheckedChange={(checked) =>
              onChange(
                calendarFeedSourceSchema.options.filter((other) =>
                  other === kind ? checked === true : chosen.includes(other)
                )
              )
            }
            {...(NOTE_OF[kind] && { 'aria-describedby': NOTE_OF[kind] })}
          />
          {SOURCES[kind].filterLabel}
        </label>
      ))}
      {mayRead('recording') && (
        <p id={RECORDINGS_NOTE_ID} className="m-0 text-sm text-muted-foreground">
          Aufnahmen verraten, mit wem du dich wann getroffen hast.
        </p>
      )}
      {chosen.length === 0 && <p className="m-0 mt-2">Wähle mindestens eine Art aus.</p>}
    </fieldset>
  );
}

/** `calendar` is `mine` or a project's slug. */
export function FileDialog({ calendar, onClose }: { calendar: string; onClose: () => void }) {
  const [kinds, setKinds] = useState(DEFAULT_KINDS);
  const download = useMutation({
    meta: SILENT,
    mutationFn: async () => {
      // Without `sources` the file holds no recordings, so what was chosen is always said.
      const res = await getContractsClient().calendar.file({
        query: { calendar, sources: kinds.join(',') },
      });
      if (res.status === 503) {
        throw new ApiError(
          503,
          'Ein Teil des Kalenders ist gerade nicht lesbar. Es wurde nichts geladen. Versuche es später noch einmal.'
        );
      }
      if (res.status !== 200) throw failure(res);
      try {
        await downloadBlob(
          new Blob([res.body], { type: 'text/calendar;charset=utf-8' }),
          'kalender.ics'
        );
      } catch (error) {
        throw new SaveError(
          error instanceof Error ? error.message : 'Die Datei konnte nicht gespeichert werden.'
        );
      }
    },
    onSuccess: onClose,
  });
  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogFrame title="Als Datei laden" className="sm:max-w-[440px]">
        <p className="m-0">
          Eine .ics-Datei mit dem Stand von jetzt. Google, Outlook und abonnierte Kalender sind
          nicht darin.
        </p>
        <Kinds chosen={kinds} onChange={setKinds} />
        <p id={EVENTS_NOTE_ID} className="m-0 text-sm text-muted-foreground">
          {EVENTS_NOTE}
        </p>
        {download.error && (
          <ErrorText>
            {download.error instanceof SaveError
              ? download.error.message
              : messageOf(download.error)}
          </ErrorText>
        )}
        <button
          type="button"
          disabled={kinds.length === 0 || download.isPending}
          className={`${primaryButton} self-end`}
          onClick={() => download.mutate()}
        >
          Datei laden
        </button>
      </DialogFrame>
    </Dialog>
  );
}

/** The secret link another calendar subscribes to: one per person and calendar. */
export function FeedDialog({ calendar, onClose }: { calendar: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const queryKey = ['calendar-feed', calendar];
  const link = useQuery({
    queryKey,
    queryFn: async () => {
      const res = await getContractsClient().calendar.feed.get({ query: { calendar } });
      if (res.status !== 200) throw failure(res);
      return res.body;
    },
    // A secret, and it may have been replaced elsewhere.
    staleTime: 0,
    gcTime: 0,
    meta: SILENT,
  });
  const feed = link.data?.feed ?? null;
  const [picked, setPicked] = useState<CalendarFeedSource[] | null>(null);
  const kinds = picked ?? feed?.sources ?? DEFAULT_KINDS;
  const isChanged = !!feed && kinds.join() !== feed.sources.join();
  const [copy, setCopy] = useState<{ url: string; isDone: boolean } | null>(null);
  const copied = !!feed && copy?.url === feed.url ? copy : null;
  const isCopied = !!copied?.isDone;
  useAnnouncement(isCopied ? 'Link kopiert.' : '');

  const create = useMutation({
    meta: SILENT,
    gcTime: 0,
    mutationFn: async () => {
      const res = await getContractsClient().calendar.feed.create({
        body: { calendar, sources: kinds },
      });
      if (res.status !== 201) throw failure(res);
      return res.body;
    },
    onSuccess: (created) => {
      queryClient.setQueryData(queryKey, { feed: created });
      setPicked(null);
    },
    // The old link may be gone already: ask what there is now.
    onError: () => queryClient.invalidateQueries({ queryKey }),
  });
  const remove = useMutation({
    meta: SILENT,
    mutationFn: async () => {
      const res = await getContractsClient().calendar.feed.remove({ query: { calendar } });
      if (res.status !== 200) throw failure(res);
    },
    onSuccess: () => {
      queryClient.setQueryData(queryKey, { feed: null });
      setPicked(null);
    },
  });
  const isBusy = create.isPending || remove.isPending;
  const error = create.error ?? remove.error;

  const renew = async () => {
    const isSure = await confirm({
      title: 'Neuen Link erstellen?',
      description:
        'Der alte Link funktioniert dann nicht mehr. Wer ihn abonniert hat, braucht den neuen.',
      confirmLabel: 'Neu erstellen',
      variant: 'default',
    });
    if (!isSure) return;
    remove.reset();
    create.mutate();
  };
  const turnOff = async () => {
    const isSure = await confirm({
      title: 'Link abschalten?',
      description: 'Wer ihn abonniert hat, bekommt darüber keine Termine mehr.',
      confirmLabel: 'Abschalten',
    });
    if (!isSure) return;
    create.reset();
    remove.mutate();
  };

  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogFrame title="Link zum Abonnieren" className="sm:max-w-[440px]">
        <p className="m-0">
          Wer den Link hat, sieht die Termine ohne Anmeldung.{' '}
          <span id={EVENTS_NOTE_ID}>{EVENTS_NOTE}</span> Google, Outlook und abonnierte Kalender
          sind nie darin.
        </p>
        {link.isError ? (
          // Not „no link yet“: creating one would end a link that may exist.
          <>
            <ErrorText>{messageOf(link.error)}</ErrorText>
            <button
              type="button"
              className={`${plainButton} self-start`}
              onClick={() => void link.refetch()}
            >
              Nochmal versuchen
            </button>
          </>
        ) : !link.data ? (
          <WidgetNote>Wird geladen …</WidgetNote>
        ) : (
          <>
            {feed && (
              <div className="flex flex-col gap-1">
                <label className="flex flex-col gap-1">
                  Link
                  <input
                    type="text"
                    readOnly
                    value={feed.url}
                    onFocus={(event) => event.target.select()}
                    className={textField}
                  />
                </label>
                <button
                  type="button"
                  className={`${plainButton} self-start`}
                  onClick={() => {
                    void copyToClipboard(feed.url).then(
                      () => setCopy({ url: feed.url, isDone: true }),
                      () => setCopy({ url: feed.url, isDone: false })
                    );
                  }}
                >
                  {isCopied ? 'Kopiert' : 'Link kopieren'}
                </button>
                {copied?.isDone === false && (
                  <ErrorText>
                    Kopieren ging nicht. Markiere den Link und kopiere ihn selbst.
                  </ErrorText>
                )}
              </div>
            )}
            <Kinds chosen={kinds} onChange={setPicked} />
            {isChanged && (
              <p className="m-0">
                Die Auswahl gilt erst für einen neuen Link. Der jetzige zeigt weiter:{' '}
                {feed.sources.map((kind) => SOURCES[kind].filterLabel).join(', ')}.
              </p>
            )}
            {error && <ErrorText>{messageOf(error)}</ErrorText>}
            <div className="flex flex-wrap justify-end gap-2">
              {feed && (
                <button
                  type="button"
                  disabled={isBusy}
                  className={plainButton}
                  onClick={() => void turnOff()}
                >
                  Link abschalten
                </button>
              )}
              <button
                type="button"
                disabled={isBusy || kinds.length === 0}
                className={primaryButton}
                onClick={() => (feed ? void renew() : create.mutate())}
              >
                {feed ? 'Neuen Link erstellen' : 'Link erstellen'}
              </button>
            </div>
          </>
        )}
      </DialogFrame>
    </Dialog>
  );
}
