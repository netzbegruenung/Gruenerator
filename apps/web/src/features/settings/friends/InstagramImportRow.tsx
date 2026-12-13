/**
 * „Instagram-Export“ in den Einstellungen der Grünerator Friends: die Person
 * lädt die ZIP aus „Deine Informationen exportieren“ (Format JSON) hoch, der
 * Browser liest daraus nur Posts, Reels, Stories und Kennzahlen
 * (`instagramExport.ts`) und schickt sie in Paketen an
 * `POST /api/friends/social-import/instagram`. Der Social-Media-Friend liest sie
 * über `social_posts_lesen` mit `eigene: true`.
 */
import { type SocialImportStatus } from '@gruenerator/contracts';
import { ApiError, getContractsClient } from '@gruenerator/shared/api';
import { Button, useAnnouncement } from '@gruenerator/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';

import SettingsRow from '../components/SettingsRow';

import { importBatches, InstagramExportError, readInstagramExport } from './instagramExport';

/** Direkt zu „Deine Informationen exportieren“ in der Kontenübersicht von Meta. */
const EXPORT_URL = 'https://accountscenter.instagram.com/info_and_permissions/dyi/';

const STATUS_KEY = ['friends', 'social-import'] as const;

const dateFmt = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium' });
const day = (iso: string | null) => (iso ? dateFmt.format(new Date(iso)) : '');

function statusLine(status: SocialImportStatus | null): string {
  if (!status || status.posts === 0) return 'Noch nichts importiert.';
  return `${status.posts} ${status.posts === 1 ? 'Beitrag' : 'Beiträge'} vom ${day(status.oldest)} bis ${day(status.newest)}, importiert am ${day(status.importedAt)}.`;
}

export default function InstagramImportRow() {
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  useAnnouncement(progress ?? '', 'polite');
  useAnnouncement(error ?? '', 'assertive');

  const status = useQuery({
    queryKey: STATUS_KEY,
    queryFn: async () => {
      const res = await getContractsClient().friends.socialImportStatus();
      if (res.status !== 200) throw new ApiError(res.status, 'Import-Stand nicht geladen');
      return res.body.imports.find((i) => i.platform === 'instagram') ?? null;
    },
  });

  const upload = useMutation({
    mutationFn: async (file: File) => {
      setError(null);
      setProgress('Lese den Export …');
      const data = await readInstagramExport(file);
      const batches = importBatches(data);
      let last: SocialImportStatus | null = null;
      for (const [i, body] of batches.entries()) {
        setProgress(
          batches.length > 1
            ? `Speichere ${data.posts.length} Beiträge (${i + 1}/${batches.length}) …`
            : `Speichere ${data.posts.length} Beiträge …`
        );
        const res = await getContractsClient().friends.socialImport({
          params: { platform: 'instagram' },
          body,
        });
        if (res.status !== 200) throw new ApiError(res.status, 'Import fehlgeschlagen');
        last = res.body;
      }
      return last;
    },
    onSuccess: (next) => {
      queryClient.setQueryData(STATUS_KEY, next);
      setProgress(`Fertig. ${statusLine(next)}`);
    },
    onError: (e) => {
      setProgress(null);
      setError(
        e instanceof InstagramExportError
          ? e.message
          : 'Der Import hat nicht geklappt. Bitte versuche es noch einmal.'
      );
    },
  });

  const remove = useMutation({
    mutationFn: async () => {
      const res = await getContractsClient().friends.deleteSocialImport({
        params: { platform: 'instagram' },
      });
      if (res.status !== 200) throw new ApiError(res.status, 'Löschen fehlgeschlagen');
      return res.body;
    },
    onSuccess: (next) => {
      queryClient.setQueryData(STATUS_KEY, next);
      setConfirmDelete(false);
      setProgress('Import gelöscht.');
    },
    onError: () => setError('Der Import ließ sich nicht löschen. Bitte versuche es noch einmal.'),
  });

  const imported = (status.data?.posts ?? 0) > 0;
  const busy = upload.isPending || remove.isPending;

  return (
    <SettingsRow id="friends.social.instagram_export">
      <div className="flex max-w-sm flex-col items-end gap-1.5 text-right">
        <input
          ref={inputRef}
          type="file"
          className="hidden"
          accept=".zip,application/zip"
          aria-label="Instagram-Export auswählen"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) upload.mutate(file);
            // Zurücksetzen, sonst löst dieselbe Datei kein change mehr aus.
            e.target.value = '';
          }}
        />
        <p className="m-0 text-xs text-grey-600 dark:text-grey-400">
          {status.isError ? 'Stand konnte nicht geladen werden.' : statusLine(status.data ?? null)}
        </p>
        <div className="flex flex-wrap justify-end gap-xs">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
          >
            {imported ? 'Neuen Export hochladen' : 'Export hochladen'}
          </Button>
          {imported &&
            (confirmDelete ? (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  disabled={busy}
                  onClick={() => remove.mutate()}
                >
                  Wirklich löschen
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => setConfirmDelete(false)}
                >
                  Abbrechen
                </Button>
              </>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() => setConfirmDelete(true)}
              >
                Import löschen
              </Button>
            ))}
        </div>
        {/* Das Ergebnis steht in der Statuszeile; „Fertig.“ hört nur der Screenreader. */}
        {busy && progress && (
          <p className="m-0 text-xs text-grey-600 dark:text-grey-400">{progress}</p>
        )}
        {error && <p className="m-0 text-xs text-red-700 dark:text-red-300">{error}</p>}
        {!imported && (
          <p className="m-0 text-xs text-grey-500 dark:text-grey-400">
            In Instagram:{' '}
            <a href={EXPORT_URL} target="_blank" rel="noreferrer" className="underline">
              Deine Informationen exportieren
            </a>{' '}
            → Auf Gerät exportieren, Format JSON, Gesamter Zeitraum. Instagram schickt dir den Link
            per Mail, das kann dauern.
          </p>
        )}
      </div>
    </SettingsRow>
  );
}
