import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  FieldError,
  Input,
  toast,
  useAnnouncement,
} from '@gruenerator/ui';
import {
  connectionErrorMessage,
  generateDisplayName,
  useAddShareLink,
  useRenewShareLink,
  useShareLinkCheck,
  useTestConnection,
  validateShareLink,
  type ConnectionTestResult,
  type ShareLink,
} from '@gruenerator/wolke';
import { useId, useState, type FormEvent } from 'react';
import { FiCheck, FiLoader, FiLock } from 'react-icons/fi';

import { IS_GRUENERATOR, productText } from '../../../config/product';

import { errorText } from './wolkeFolder';

import useDebounce from '@/components/hooks/useDebounce';

const GUIDE_URL = 'https://doku.gruenerator.eu/docs/guides/verbinden/gruene-wolke-einbinden';

function foundText(result: ConnectionTestResult): string {
  if (!result.success) return 'Ordner gefunden. Er ist mit einem Passwort geschützt.';
  if (result.canWrite) return 'Ordner gefunden. Der Link erlaubt Lesen und Bearbeiten.';
  if (result.canWrite === false) return 'Ordner gefunden. Der Link erlaubt Lesen.';
  return 'Ordner gefunden.';
}

interface WolkeLinkDialogProps {
  /** Gesetzt: den Link dieser Verbindung erneuern. Sonst eine neue anlegen. */
  renew?: ShareLink;
  onClose: () => void;
  onCloseAutoFocus: (event: Event) => void;
}

/** „Ordner verbinden" und „Link erneuern": Link einfügen, prüfen lassen, speichern. */
const WolkeLinkDialog = ({ renew, onClose, onCloseAutoFocus }: WolkeLinkDialogProps) => {
  const id = useId();
  const [url, setUrl] = useState('');
  const [password, setPassword] = useState('');
  // `null`: noch nichts getippt, dann gilt der Name aus der Wolke.
  const [typedName, setTypedName] = useState<string | null>(null);
  const [error, setError] = useState<{ field: 'link' | 'password'; text: string } | null>(null);

  const trimmed = url.trim();
  const settled = useDebounce(trimmed, 400);
  const checkable = settled === trimmed && validateShareLink(trimmed).isValid;
  const check = useShareLinkCheck(checkable ? trimmed : null);
  const test = useTestConnection();
  const add = useAddShareLink();
  const renewLink = useRenewShareLink();

  const result = checkable ? check.data : undefined;
  const needsPassword = result?.errorCode === 'password_required';
  const checking = checkable && check.isFetching;
  const saving = test.isPending || add.isPending || renewLink.isPending;
  const ready = !checking && (result?.success === true || (needsPassword && password !== ''));

  let linkError: string | null = null;
  if (error?.field === 'link') linkError = error.text;
  else if (trimmed && settled === trimmed && !checkable)
    linkError = productText('Das ist kein Freigabe-Link aus der Wolke.');
  else if (checkable && check.isError)
    linkError = 'Der Link konnte gerade nicht geprüft werden. Versuch es gleich noch einmal.';
  else if (result && !result.success && !needsPassword)
    linkError = productText(connectionErrorMessage(result.errorCode));
  const passwordError = error?.field === 'password' ? error.text : null;

  let statusText = '';
  if (checking) statusText = 'Link wird geprüft …';
  else if (!linkError && result && (result.success || needsPassword))
    statusText = foundText(result);
  useAnnouncement(statusText);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!ready || saving) return;
    setError(null);
    try {
      let folderName = result?.folderName;
      if (needsPassword) {
        const withPassword = await test.mutateAsync({ shareLink: trimmed, password });
        if (!withPassword.success) {
          setError(
            withPassword.errorCode === 'password_required'
              ? { field: 'password', text: 'Das Passwort stimmt nicht.' }
              : { field: 'link', text: productText(connectionErrorMessage(withPassword.errorCode)) }
          );
          return;
        }
        folderName = withPassword.folderName;
      }
      const secret = needsPassword ? password : undefined;
      if (renew) {
        const { writeRevoked, canWrite } = await renewLink.mutateAsync({
          id: renew.id,
          url: trimmed,
          password: secret,
        });
        if (writeRevoked) {
          toast.warning(
            canWrite === null
              ? 'Link erneuert. Ob er Bearbeiten erlaubt, ließ sich nicht abfragen, deshalb ist Ablegen jetzt aus. Schalte es am Ordner wieder ein.'
              : productText(
                  'Link erneuert. Er erlaubt kein Bearbeiten, der Grünerator liest den Ordner deshalb nur noch.'
                )
          );
        } else {
          toast.success('Link erneuert');
        }
      } else {
        await add.mutateAsync({
          url: trimmed,
          label: typedName?.trim() || folderName || '',
          password: secret,
        });
        toast.success('Ordner verbunden');
      }
      onClose();
    } catch (cause) {
      setError({ field: 'link', text: errorText(cause) });
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="rounded-2xl text-[15px] sm:max-w-[460px]"
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <form onSubmit={(event) => void submit(event)} className="flex min-w-0 flex-col gap-[18px]">
          <DialogHeader className="text-left">
            <DialogTitle className="font-[Raleway] text-xl font-semibold text-foreground-heading">
              {renew ? 'Link erneuern' : 'Ordner verbinden'}
            </DialogTitle>
            <DialogDescription className="text-sm">
              {renew
                ? `Name, Rechte und Projekte von „${generateDisplayName(renew)}“ bleiben.`
                : productText(
                    'Teile den Ordner in der Wolke per Link und füge den Link hier ein.'
                  )}{' '}
              {IS_GRUENERATOR && (
                <a
                  href={GUIDE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary-600 underline underline-offset-2 dark:text-primary-400"
                >
                  Anleitung
                </a>
              )}
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${id}-link`} className="font-bold">
              {productText('Freigabe-Link aus der Wolke')}
            </label>
            <Input
              id={`${id}-link`}
              type="text"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              value={url}
              onChange={(event) => {
                setUrl(event.target.value);
                setError(null);
              }}
              aria-invalid={linkError ? true : undefined}
              aria-describedby={linkError ? `${id}-link-error` : `${id}-link-status`}
            />
            <div id={`${id}-link-status`} className="text-sm">
              {checking && (
                <span className="flex items-center gap-1.5 text-muted-foreground">
                  <FiLoader aria-hidden className="size-4 shrink-0 animate-spin" />
                  {statusText}
                </span>
              )}
              {!checking && !linkError && result?.success && (
                <span className="flex items-center gap-1.5 text-primary-600 dark:text-primary-400">
                  <FiCheck aria-hidden className="size-4 shrink-0" />
                  {statusText}
                </span>
              )}
              {!checking && !linkError && needsPassword && (
                <span className="flex items-center gap-1.5 text-muted-foreground">
                  <FiLock aria-hidden className="size-4 shrink-0" />
                  {statusText}
                </span>
              )}
            </div>
            <FieldError
              id={`${id}-link-error`}
              className="m-0 text-sm text-red-700 dark:text-red-300"
            >
              {!checking && linkError}
            </FieldError>
          </div>

          {needsPassword && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${id}-password`} className="font-bold">
                Passwort
              </label>
              <Input
                id={`${id}-password`}
                type="password"
                autoComplete="off"
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value);
                  setError(null);
                }}
                aria-invalid={passwordError ? true : undefined}
                aria-describedby={passwordError ? `${id}-password-error` : undefined}
              />
              <FieldError
                id={`${id}-password-error`}
                className="m-0 text-sm text-red-700 dark:text-red-300"
              >
                {passwordError}
              </FieldError>
            </div>
          )}

          {!renew && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${id}-name`} className="font-bold">
                Name
              </label>
              <Input
                id={`${id}-name`}
                type="text"
                autoComplete="off"
                value={typedName ?? result?.folderName ?? ''}
                onChange={(event) => setTypedName(event.target.value)}
              />
            </div>
          )}

          <p className="m-0 text-sm text-muted-foreground">
            {productText(
              'Soll der Grünerator auch ablegen, stell den Link in der Wolke auf „Bearbeiten erlauben“.'
            )}
          </p>

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="brand-ghost"
              size="brand-sm"
              className="pointer-coarse:h-11"
              onClick={onClose}
            >
              Abbrechen
            </Button>
            <Button
              type="submit"
              variant="brand"
              size="brand-sm"
              className="pointer-coarse:h-11"
              disabled={!ready || saving}
            >
              {renew ? 'Erneuern' : 'Verbinden'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default WolkeLinkDialog;
