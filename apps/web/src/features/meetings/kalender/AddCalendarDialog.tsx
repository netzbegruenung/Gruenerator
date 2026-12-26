import { CALENDAR_MAX_FILE_BYTES } from '@gruenerator/contracts';
import { Dialog, DialogFrame } from '@gruenerator/ui';
import { useRef, useState, type ChangeEvent } from 'react';

import { primaryButton } from '../components/buttons';
import { ErrorText } from '../components/ErrorText';
import { messageOf } from '../useMeetings';

import { useAddSubscription } from './useSubscriptions';

export type AddWay = 'link' | 'file';

const WAYS: { way: AddWay; label: string }[] = [
  { way: 'link', label: 'Per Link abonnieren' },
  { way: 'file', label: 'Datei importieren' },
];
const NAME_MAX = 80;

const field =
  'h-12 w-full rounded-control border border-solid border-grey-400 bg-background px-3 font-[inherit] text-base text-foreground dark:border-grey-600';

/** A calendar of another service: by its link, which stays up to date, or as a file. */
export function AddCalendarDialog({
  way: initialWay,
  onAdded,
  onClose,
}: {
  way: AddWay;
  onAdded: () => void;
  onClose: () => void;
}) {
  const [way, setWay] = useState(initialWay);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [content, setContent] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const add = useAddSubscription();
  const nameRef = useRef<HTMLInputElement>(null);
  const picked = useRef<File | null>(null);
  /** The name taken from a file; one that was typed stays. */
  const suggested = useRef('');
  const source = way === 'link' ? url.trim() : content;
  const isReady = !!name.trim() && !!source;

  const pick = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    picked.current = file;
    setContent(null);
    setFileError(null);
    add.reset();
    if (!file) return;
    if (file.size > CALENDAR_MAX_FILE_BYTES) return setFileError('Die Datei ist größer als 2 MB');
    try {
      const text = await file.text();
      // Another one was picked meanwhile.
      if (picked.current !== file) return;
      setContent(text);
    } catch {
      return setFileError('Die Datei lässt sich nicht lesen.');
    }
    const suggestion = file.name.replace(/\.ics$/i, '').slice(0, NAME_MAX);
    const replaced = suggested.current;
    suggested.current = suggestion;
    setName((current) => (current && current !== replaced ? current : suggestion));
  };

  const submit = () => {
    if (!isReady || add.isPending) return;
    add.mutate(
      way === 'link'
        ? { kind: 'link', name: name.trim(), url: url.trim() }
        : { kind: 'file', name: name.trim(), content: content ?? '' },
      {
        onSuccess: () => {
          onAdded();
          onClose();
        },
      }
    );
  };

  const error = (way === 'file' && fileError) || (add.error && messageOf(add.error));

  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogFrame title="Kalender hinzufügen" className="sm:max-w-[440px]" initialFocus={nameRef}>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <fieldset className="m-0 flex flex-wrap gap-x-6 border-none p-0">
            <legend className="sr-only">Woher kommt der Kalender?</legend>
            {WAYS.map((option) => (
              <label key={option.way} className="flex min-h-11 cursor-pointer items-center gap-2">
                <input
                  type="radio"
                  name="calendar-way"
                  className="size-4 accent-primary-600"
                  checked={way === option.way}
                  onChange={() => {
                    setWay(option.way);
                    add.reset();
                  }}
                />
                {option.label}
              </label>
            ))}
          </fieldset>
          <label className="flex flex-col gap-1">
            Name
            <input
              ref={nameRef}
              type="text"
              value={name}
              maxLength={NAME_MAX}
              onChange={(event) => setName(event.target.value)}
              className={field}
            />
          </label>
          {/* Both stay in the page, so a picked file survives a look at the other way. */}
          <div hidden={way !== 'link'} className="flex flex-col gap-2 [&[hidden]]:hidden">
            <label className="flex flex-col gap-1">
              Adresse
              <input
                type="text"
                inputMode="url"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={2048}
                value={url}
                onChange={(event) => setUrl(event.target.value)}
                aria-describedby="calendar-link-note"
                className={field}
              />
            </label>
            <p id="calendar-link-note" className="m-0 text-sm text-muted-foreground">
              Mit einem Link (https:// oder webcal://) bleibt der Kalender von selbst aktuell. Die
              Adresse wird verschlüsselt gespeichert und nicht wieder angezeigt.
            </p>
          </div>
          <div hidden={way !== 'file'} className="flex flex-col gap-2 [&[hidden]]:hidden">
            <label className="flex flex-col gap-1">
              Datei (.ics)
              <input
                type="file"
                accept=".ics,text/calendar"
                onChange={(event) => void pick(event)}
                aria-describedby="calendar-file-note"
                className="min-h-11 w-full font-[inherit] text-base text-foreground"
              />
            </label>
            <p id="calendar-file-note" className="m-0 text-sm text-muted-foreground">
              Höchstens 2 MB. Eine Datei aktualisiert sich nicht von selbst.
            </p>
          </div>
          {error && <ErrorText>{error}</ErrorText>}
          <button
            type="submit"
            disabled={!isReady || add.isPending}
            className={`${primaryButton} self-end`}
          >
            {way === 'link' ? 'Abonnieren' : 'Importieren'}
          </button>
        </form>
      </DialogFrame>
    </Dialog>
  );
}
