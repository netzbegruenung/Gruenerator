import { useMediaQuery } from '@gruenerator/shared/hooks';
import { Button, Skeleton, toast } from '@gruenerator/ui';
import {
  useDeleteShareLink,
  useRestoreShareLink,
  useShareLinks,
  type ShareLink,
} from '@gruenerator/wolke';
import { useEffect, useRef, useState } from 'react';
import { FiCloud } from 'react-icons/fi';

import { productText } from '../../../config/product';

import { actionsButtonId, errorText } from './wolkeFolder';
import WolkeFolderList from './WolkeFolderList';
import WolkeFolderTable, { type WolkeFolderActions } from './WolkeFolderTable';
import WolkeLinkDialog from './WolkeLinkDialog';
import WolkePasswordDialog from './WolkePasswordDialog';
import WolkeShareDialog from './WolkeShareDialog';

/** Darunter ist neben der Navigation der Einstellungen kein Platz für vier Spalten. */
const NARROW = '(width < 60rem)';

const CONNECT_BUTTON_ID = 'wolke-ordner-verbinden';
const focusConnectButton = () => document.getElementById(CONNECT_BUTTON_ID)?.focus();

type OpenDialog = { kind: 'connect' } | { kind: 'renew' | 'password' | 'share'; link: ShareLink };

/** Bereich „Grüne Wolke" der Einstellungen: verbundene Ordner und ihre Rechte. */
const WolkeFolders = () => {
  const { data: links = [], isPending, isError, refetch } = useShareLinks();
  const disconnect = useDeleteShareLink();
  const restore = useRestoreShareLink();
  const narrow = useMediaQuery(NARROW);
  const [dialog, setDialog] = useState<OpenDialog | null>(null);

  // Mit der getrennten Zeile verschwindet auch das Element, das den Fokus hatte.
  const linkCount = links.length;
  const previousCount = useRef(linkCount);
  useEffect(() => {
    if (linkCount < previousCount.current && document.activeElement === document.body) {
      focusConnectButton();
    }
    previousCount.current = linkCount;
  }, [linkCount]);

  const undo = async (id: string) => {
    try {
      await restore.mutateAsync(id);
      toast.success('Ordner wieder verbunden');
    } catch (error) {
      toast.error(errorText(error));
    }
  };

  const actions: WolkeFolderActions = {
    onRenew: (link) => setDialog({ kind: 'renew', link }),
    onPassword: (link) => setDialog({ kind: 'password', link }),
    onShare: (link) => setDialog({ kind: 'share', link }),
    onDisconnect: (link) => {
      void disconnect
        .mutateAsync(link.id)
        .then(({ undoable }) =>
          toast.success('Ordner getrennt', {
            duration: 10_000,
            action: undoable
              ? { label: 'Rückgängig', onClick: () => void undo(link.id) }
              : undefined,
          })
        )
        .catch((error: unknown) => toast.error(errorText(error)));
    },
  };

  const closeDialog = () => setDialog(null);
  // Der Auslöser war oft ein Menüpunkt, den es nicht mehr gibt.
  const returnFocus = (link?: ShareLink) => (event: Event) => {
    event.preventDefault();
    const actionsButton = link && document.getElementById(actionsButtonId(link.id));
    if (actionsButton) actionsButton.focus();
    else focusConnectButton();
  };

  return (
    <section aria-labelledby="wolke-ordner" className="flex flex-col gap-3.5">
      <div className="flex items-center justify-between gap-4">
        <h2
          id="wolke-ordner"
          className="m-0 font-[Raleway] text-xl font-semibold text-foreground-heading"
        >
          {productText('Grüne Wolke')}
        </h2>
        <Button
          id={CONNECT_BUTTON_ID}
          type="button"
          variant="brand"
          size="brand-sm"
          className="pointer-coarse:h-11"
          onClick={() => setDialog({ kind: 'connect' })}
        >
          Ordner verbinden
        </Button>
      </div>

      {isPending && (
        <div role="status" aria-label="Ordner werden geladen" className="flex flex-col gap-4 py-2">
          <Skeleton className="h-7 w-full" />
          <Skeleton className="h-7 w-full" />
        </div>
      )}
      {isError && (
        <div role="alert" className="flex flex-wrap items-center gap-x-3 text-[15px]">
          Deine Ordner konnten nicht geladen werden.
          <Button type="button" variant="outline" size="sm" onClick={() => void refetch()}>
            Erneut versuchen
          </Button>
        </div>
      )}
      {!isPending && !isError && linkCount === 0 && (
        <div className="flex flex-col items-center gap-1.5 rounded-xl border border-dashed border-grey-400 px-6 py-10 text-center dark:border-grey-600">
          <FiCloud
            aria-hidden
            strokeWidth={1.5}
            className="size-8 text-primary-600 dark:text-primary-400"
          />
          <p className="m-0 text-base text-foreground">Noch kein Ordner verbunden</p>
          <p className="m-0 max-w-[340px] text-[15px] text-muted-foreground">
            {productText(
              'Mit einem Freigabe-Link aus der Wolke findet der Grünerator deine Dateien im Chat.'
            )}
          </p>
        </div>
      )}
      {linkCount > 0 &&
        (narrow ? (
          <WolkeFolderList links={links} actions={actions} />
        ) : (
          <WolkeFolderTable links={links} actions={actions} />
        ))}

      {dialog?.kind === 'connect' && (
        <WolkeLinkDialog onClose={closeDialog} onCloseAutoFocus={returnFocus()} />
      )}
      {dialog?.kind === 'renew' && (
        <WolkeLinkDialog
          renew={dialog.link}
          onClose={closeDialog}
          onCloseAutoFocus={returnFocus(dialog.link)}
        />
      )}
      {dialog?.kind === 'password' && (
        <WolkePasswordDialog
          link={dialog.link}
          onClose={closeDialog}
          onCloseAutoFocus={returnFocus(dialog.link)}
        />
      )}
      {dialog?.kind === 'share' && (
        <WolkeShareDialog
          link={dialog.link}
          onClose={closeDialog}
          onCloseAutoFocus={returnFocus(dialog.link)}
        />
      )}
    </section>
  );
};

export default WolkeFolders;
