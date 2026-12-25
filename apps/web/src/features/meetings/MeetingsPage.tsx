import {
  Button,
  cn,
  ConfirmDialogProvider,
  useAnnouncement,
  widgetFrame,
  WidgetNote,
} from '@gruenerator/ui';
import { useEffect, useState } from 'react';
import { PiMagnifyingGlass, PiMicrophone, PiUploadSimple } from 'react-icons/pi';
import { useSearchParams } from 'react-router-dom';

import withAuthRequired from '../../components/common/LoginRequired/withAuthRequired';
import PageContainer from '../../components/common/PageContainer';
import useDebounce from '../../components/hooks/useDebounce';

import { primaryButton } from './components/buttons';
import { MeetingRow } from './components/MeetingRow';
import { PendingRecordings } from './components/PendingRecordings';
import { RecordDialog } from './components/RecordDialog';
import { UploadDialog } from './components/UploadDialog';
import { MeetingsTabs } from './termine/MeetingsTabs';
import { messageOf, useMeetings } from './useMeetings';

/** Holds what is typed, so the list renders once per search and not per letter. */
function SearchField({
  isShown,
  onSearch,
}: {
  /** On a phone the field stays hidden until asked for. */
  isShown: boolean;
  onSearch: (search: string) => void;
}) {
  const [term, setTerm] = useState('');
  const search = useDebounce(term.trim(), 250);
  useEffect(() => onSearch(search), [search, onSearch]);

  return (
    <div
      role="search"
      className={cn(
        'mb-6 flex h-11 items-center gap-3 rounded-full border border-grey-300 px-6 max-md:px-5 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary-600 dark:border-grey-600',
        !isShown && !term && 'max-md:hidden'
      )}
    >
      <PiMagnifyingGlass aria-hidden className="size-5 shrink-0 text-muted-foreground" />
      <input
        type="search"
        aria-label="Meetings durchsuchen"
        placeholder="Thema, Person oder Zitat suchen …"
        maxLength={200}
        value={term}
        onChange={(event) => setTerm(event.target.value)}
        className="h-full min-w-0 flex-1 border-none bg-transparent font-[inherit] text-widget text-foreground outline-none pointer-coarse:text-base"
      />
    </div>
  );
}

function MeetingsPage() {
  // In the address, so the shortcut and the recording pill can open the dialog.
  const [params, setParams] = useSearchParams();
  const isRecordOpen = params.has('aufnehmen');
  const setRecordOpen = (isOpen: boolean) =>
    setParams(isOpen ? { aufnehmen: '1' } : {}, { replace: true });
  const [upload, setUpload] = useState<{ recordingId: string | null } | null>(null);
  const [search, setSearch] = useState('');
  const [isSearchShown, setIsSearchShown] = useState(false);
  const { data: meetings, error, isPending, refetch } = useMeetings(search);
  useAnnouncement(search && meetings ? `${meetings.length} Treffer` : '');

  return (
    <PageContainer maxWidth="md" bgClassName="bg-background" className="max-md:pt-14 max-md:pb-32">
      <header className="mb-2 flex items-center gap-2">
        <h1 className="m-0 mr-auto text-[28px] leading-tight font-medium">Meetings</h1>
        <Button
          variant="ghost"
          size="icon"
          className="size-11 rounded-full text-foreground md:hidden"
          aria-label="Meetings durchsuchen"
          aria-expanded={isSearchShown}
          onClick={() => setIsSearchShown((isShown) => !isShown)}
        >
          <PiMagnifyingGlass aria-hidden className="size-5" />
        </Button>
        <Button
          variant="brand-outline"
          className="h-11 px-5 text-widget font-normal has-[>svg]:px-5 max-md:size-11 max-md:border-none max-md:p-0 max-md:has-[>svg]:px-0"
          onClick={() => setUpload({ recordingId: null })}
        >
          <PiUploadSimple aria-hidden className="size-5" />
          <span className="max-md:sr-only">Hochladen</span>
        </Button>
        <button
          type="button"
          onClick={() => setRecordOpen(true)}
          className={cn(
            primaryButton,
            'max-md:fixed max-md:bottom-[calc(1.75rem+env(safe-area-inset-bottom))] max-md:left-1/2 max-md:z-10 max-md:min-h-14 max-md:-translate-x-1/2 max-md:px-7 max-md:text-widget-title max-md:shadow-lg'
          )}
        >
          <PiMicrophone aria-hidden className="size-5" />
          Aufnehmen
        </button>
      </header>

      <MeetingsTabs current="/meetings" />

      <SearchField isShown={isSearchShown} onSearch={setSearch} />

      <PendingRecordings />

      {isPending ? (
        <WidgetNote>Meetings werden geladen …</WidgetNote>
      ) : !meetings ? (
        <div role="alert" className="flex flex-col items-start gap-sm">
          <WidgetNote>{messageOf(error)}</WidgetNote>
          <Button variant="outline" size="sm" onClick={() => void refetch()}>
            Nochmal versuchen
          </Button>
        </div>
      ) : (
        <>
          {meetings.length === 0 ? (
            <WidgetNote>
              {search
                ? 'Kein Meeting gefunden. Versuch es mit einem anderen Begriff.'
                : 'Noch keine Meetings. Nimm eins auf oder lade eine Aufnahme hoch.'}
            </WidgetNote>
          ) : (
            <ul className={cn('m-0 list-none overflow-hidden p-0', widgetFrame)}>
              {meetings.map((meeting) => (
                <MeetingRow
                  key={meeting.id}
                  meeting={meeting}
                  onUpload={(recordingId) => setUpload({ recordingId })}
                />
              ))}
            </ul>
          )}
        </>
      )}

      {isRecordOpen && <RecordDialog onClose={() => setRecordOpen(false)} />}
      {upload && <UploadDialog {...upload} onClose={() => setUpload(null)} />}
    </PageContainer>
  );
}

function MeetingsRoute() {
  return (
    <ConfirmDialogProvider>
      <MeetingsPage />
    </ConfirmDialogProvider>
  );
}

export default withAuthRequired(MeetingsRoute, { title: 'Meetings' });
