/**
 * „Als Blogartikel verwenden …“: connects the open document with a Website. Connecting opens
 * the document to everybody who may write there, so the warning and the shares that already
 * exist stand here before the click. Loaded lazily by the docs editor, like `BlogPanel`.
 */
import { siteBlogErrorSchema, type PermissionListEntry } from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FieldError,
} from '@gruenerator/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { Link } from 'react-router-dom';

import { postOfDocumentKey } from './usePostOfDocument';

interface ConnectBlogDialogProps {
  documentId: string;
  /** Only the person who owns the document may connect it; the server checks the same. */
  ownsDocument: boolean;
  userId: string;
  /** Copies the document; the dialog then continues with the copy. */
  onDuplicate: () => void;
  onConnected: () => void;
  onClose: () => void;
}

export function ConnectBlogDialog({ onClose, ...props }: ConnectBlogDialogProps) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Als Blogartikel verwenden</DialogTitle>
          <DialogDescription>
            {props.ownsDocument
              ? 'Das Dokument wird zum Entwurf im Blog einer Website. Online geht noch nichts.'
              : 'Nur wer ein Dokument besitzt, kann es als Blogartikel verwenden. Dupliziere es, die Kopie gehört dir.'}
          </DialogDescription>
        </DialogHeader>
        {props.ownsDocument ? (
          <Connect {...props} onClose={onClose} />
        ) : (
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>
              Abbrechen
            </Button>
            <Button onClick={props.onDuplicate}>Duplizieren</Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Connect({
  documentId,
  userId,
  onConnected,
  onClose,
}: Pick<ConnectBlogDialogProps, 'documentId' | 'userId' | 'onConnected' | 'onClose'>) {
  const queryClient = useQueryClient();
  const sharesLabel = useId();
  const errorId = useId();
  const [chosenId, setChosenId] = useState<string | null>(null);

  const sitesQuery = useQuery({
    // The same key as the Sites overview, so both share one cached list.
    queryKey: ['sites', 'list'],
    queryFn: async () => {
      const res = await getContractsClient().sites.listSites();
      if (res.status !== 200) throw new Error('Deine Websites konnten nicht geladen werden.');
      return res.body;
    },
  });
  const shares = useQuery({
    queryKey: ['sites', 'connect-shares', documentId],
    // Never an older answer: this is what the person decides on.
    staleTime: 0,
    gcTime: 0,
    queryFn: async () => {
      const client = getContractsClient().docs;
      const params = { id: documentId };
      const [entries, link] = await Promise.all([
        client.listPermissions({ params }),
        client.getShareSettings({ params }),
      ]);
      if (entries.status !== 200 || link.status !== 200) throw new Error('shares');
      return shareLines(entries.body, link.body, userId);
    },
  });

  const sites = sitesQuery.data?.sites.filter((site) => site.role !== 'viewer') ?? null;
  const site = sites?.find((s) => s.id === chosenId) ?? (sites?.length === 1 ? sites[0]! : null);

  const connect = useMutation({
    meta: { silent: true },
    mutationFn: async (siteId: string) => {
      const res = await getContractsClient().siteBlog.createSitePost({
        params: { id: siteId },
        body: { documentId },
      });
      if (res.status !== 201) {
        // „Schon ein Artikel“: somebody else connected it, so menu and panel are out of date.
        if (res.status === 409) {
          void queryClient.invalidateQueries({ queryKey: postOfDocumentKey(documentId) });
        }
        const parsed = siteBlogErrorSchema.safeParse(res.body);
        throw new Error(
          parsed.success ? parsed.data.error : 'Der Artikel konnte nicht angelegt werden.'
        );
      }
    },
    onSuccess: async () => {
      // The editor opens its panel on this answer.
      await queryClient.invalidateQueries({ queryKey: postOfDocumentKey(documentId) });
      void queryClient.invalidateQueries({ queryKey: ['sites', 'blog'] });
      onConnected();
    },
  });

  if (sites?.length === 0) {
    return (
      <p className="m-0 text-sm">
        Du hast noch keine Website, auf der du schreiben darfst.{' '}
        <Link to="/sites/erstellen" className="underline">
          Website anlegen
        </Link>
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-md text-sm">
      {sitesQuery.isLoading && <p className="m-0">Websites werden geladen …</p>}
      {sitesQuery.isError && (
        <Failed text={sitesQuery.error.message} onRetry={() => void sitesQuery.refetch()} />
      )}
      {sites && sites.length > 1 && (
        <fieldset className="m-0 border-0 p-0">
          <legend className="mb-xs font-medium">Auf welcher Website?</legend>
          <div className="max-h-40 overflow-y-auto">
            {sites.map((s) => (
              <label
                key={s.id}
                className="flex min-h-9 cursor-pointer items-center gap-sm rounded-md px-xs hover:bg-hover"
              >
                <input
                  type="radio"
                  name="blog-website"
                  value={s.id}
                  checked={site?.id === s.id}
                  onChange={() => setChosenId(s.id)}
                />
                <span className="flex-1">{s.site_title || s.subdomain}</span>
                <span className="text-xs text-muted-foreground">{s.subdomain}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {site && (
        <p className="m-0 rounded-md border border-grey-300 p-sm dark:border-grey-700">
          Alle, die auf <strong>{site.site_title || site.subdomain}</strong> schreiben dürfen,
          können dieses Dokument dann bearbeiten. Sie sehen auch Kommentare, frühere Versionen und
          den Chat zum Dokument. Willst du das nicht, dupliziere das Dokument vorher.
        </p>
      )}

      {shares.isLoading && <p className="m-0">Freigaben werden geladen …</p>}
      {shares.isError && (
        <Failed
          text="Die bisherigen Freigaben konnten nicht geladen werden."
          onRetry={() => void shares.refetch()}
        />
      )}
      {shares.data && shares.data.length === 0 && (
        <p className="m-0">Bisher ist das Dokument mit niemandem geteilt.</p>
      )}
      {shares.data && shares.data.length > 0 && (
        <div>
          <p id={sharesLabel} className="m-0 font-medium">
            Bisherige Freigaben bleiben bestehen
          </p>
          <ul aria-labelledby={sharesLabel} className="m-0 mt-xs max-h-40 overflow-y-auto ps-md">
            {shares.data.map((line) => (
              <li key={line.key}>{line.text}</li>
            ))}
          </ul>
        </div>
      )}

      <FieldError id={errorId}>{connect.error?.message}</FieldError>

      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Abbrechen
        </Button>
        <Button
          disabled={!site || !shares.data || connect.isPending}
          aria-describedby={connect.error ? errorId : undefined}
          onClick={() => site && connect.mutate(site.id)}
        >
          Als Blogartikel verwenden
        </Button>
      </DialogFooter>
    </div>
  );
}

function Failed({ text, onRetry }: { text: string; onRetry: () => void }) {
  const id = useId();
  return (
    <div>
      <FieldError id={id}>{text}</FieldError>
      <Button variant="outline" size="sm" className="mt-xs" onClick={onRetry}>
        Noch einmal versuchen
      </Button>
    </div>
  );
}

function shareLines(
  entries: PermissionListEntry[],
  link: {
    share_mode: 'private' | 'authenticated' | 'public';
    share_permission: 'viewer' | 'editor';
  },
  userId: string
): { key: string; text: string }[] {
  const may = (level: 'owner' | 'editor' | 'viewer') =>
    level === 'viewer' ? 'darf lesen' : 'darf bearbeiten';
  const lines = entries.flatMap((entry) => {
    if (entry.type === 'group') {
      return [
        {
          key: entry.group_id,
          text: `Projekt: ${entry.group_name} (${may(entry.permission_level)})`,
        },
      ];
    }
    if (entry.user_id === userId) return [];
    const name = entry.display_name || entry.email || 'Unbekannt';
    return [{ key: entry.user_id, text: `Person: ${name} (${may(entry.permission_level)})` }];
  });
  if (link.share_mode !== 'private') {
    const who =
      link.share_mode === 'public' ? 'Alle mit dem Link' : 'Alle Angemeldeten mit dem Link';
    const what = link.share_permission === 'editor' ? 'bearbeiten' : 'lesen';
    lines.push({ key: 'link', text: `Link: ${who} dürfen ${what}` });
  }
  return lines;
}
