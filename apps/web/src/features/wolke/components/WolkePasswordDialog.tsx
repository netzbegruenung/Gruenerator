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
} from '@gruenerator/ui';
import {
  connectionErrorMessage,
  generateDisplayName,
  useTestConnection,
  useUpdateShareLinkPassword,
  type ShareLink,
} from '@gruenerator/wolke';
import { useId, useState, type FormEvent } from 'react';

import { productText } from '../../../config/product';

import { errorText } from './wolkeFolder';

interface WolkePasswordDialogProps {
  link: ShareLink;
  onClose: () => void;
  onCloseAutoFocus: (event: Event) => void;
}

/**
 * Passwort der Freigabe setzen oder entfernen. Das gespeicherte kommt nie zum
 * Client zurück, das Feld ist deshalb immer leer.
 */
const WolkePasswordDialog = ({ link, onClose, onCloseAutoFocus }: WolkePasswordDialogProps) => {
  const id = useId();
  const [password, setPassword] = useState('');
  const [shown, setShown] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const update = useUpdateShareLinkPassword();
  const test = useTestConnection();
  const pending = update.isPending || test.isPending;

  const save = async (value: string | null) => {
    setError(null);
    try {
      if (value !== null && link.share_link) {
        // Vor dem Speichern prüfen: ein Tippfehler darf ein richtiges Passwort nicht ersetzen.
        const result = await test.mutateAsync({ shareLink: link.share_link, password: value });
        if (!result.success && result.errorCode === 'password_required') {
          setError('Das Passwort stimmt nicht.');
          return;
        }
        if (!result.success) {
          setError(productText(connectionErrorMessage(result.errorCode)));
          return;
        }
      }
      await update.mutateAsync({ id: link.id, password: value });
      toast.success(value === null ? 'Passwort entfernt' : 'Passwort gespeichert');
      onClose();
    } catch (cause) {
      setError(errorText(cause));
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (password && !pending) void save(password);
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="rounded-2xl text-[15px] sm:max-w-[460px]"
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <form onSubmit={submit} className="flex min-w-0 flex-col gap-[18px]">
          <DialogHeader className="gap-1 text-left">
            <DialogTitle className="font-[Raleway] text-xl font-semibold text-foreground-heading">
              Passwort für den Ordner
            </DialogTitle>
            <DialogDescription className="text-[15px] [overflow-wrap:anywhere]">
              {generateDisplayName(link)}
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor={`${id}-password`} className="font-bold">
                Passwort
              </label>
              <button
                type="button"
                aria-label={shown ? 'Passwort verbergen' : 'Passwort anzeigen'}
                onClick={() => setShown((value) => !value)}
                className="min-h-8 rounded px-1 text-sm text-primary-600 outline-none focus-visible:ring-2 focus-visible:ring-primary-500 dark:text-primary-400 pointer-coarse:min-h-11"
              >
                {shown ? 'Verbergen' : 'Anzeigen'}
              </button>
            </div>
            <Input
              id={`${id}-password`}
              type={shown ? 'text' : 'password'}
              autoComplete="off"
              spellCheck={false}
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                setError(null);
              }}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${id}-error` : `${id}-hint`}
            />
            <FieldError id={`${id}-error`} className="m-0 text-sm text-red-700 dark:text-red-300">
              {error}
            </FieldError>
            <p id={`${id}-hint`} className="m-0 text-sm text-muted-foreground">
              {productText('Das Passwort, mit dem der Freigabe-Link in der Wolke geschützt ist.')}
              {link.has_password && ' Es ist schon eins gespeichert, ein neues ersetzt es.'}
            </p>
          </div>

          <div className="flex items-center justify-end gap-2">
            {link.has_password && (
              <Button
                type="button"
                variant="brand-ghost"
                size="brand-sm"
                className="mr-auto -ml-4 text-red-700 dark:text-red-300 pointer-coarse:h-11"
                disabled={pending}
                onClick={() => void save(null)}
              >
                Entfernen
              </Button>
            )}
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
              disabled={!password || pending}
            >
              Speichern
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default WolkePasswordDialog;
