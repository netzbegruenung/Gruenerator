import { mailInboxAddSenderBodySchema, type MailInboxSender } from '@gruenerator/contracts';
import {
  announce,
  Badge,
  Button,
  Card,
  CardContent,
  FieldError,
  Input,
  Label,
  toast,
} from '@gruenerator/ui';
import { type FormEvent, useRef, useState } from 'react';

import { useAuthStore } from '../../stores/authStore';

import { addSenderErrorText, useAddSender, useRemoveSender } from './useMailInbox';

const ERROR_ID = 'mail-inbox-sender-error';

export default function SendersCard({ senders }: { senders: MailInboxSender[] }) {
  const loginEmail = useAuthStore((s) => s.user?.email) ?? '';
  const add = useAddSender();
  const remove = useRemoveSender();
  const inputRef = useRef<HTMLInputElement>(null);
  // `null` until the person types: the field then suggests the login address.
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isListed = senders.some((s) => s.email.toLowerCase() === loginEmail.toLowerCase());
  const value = draft ?? (isListed ? '' : loginEmail);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (add.isPending) return;
    const parsed = mailInboxAddSenderBodySchema.safeParse({ email: value.trim() });
    if (!parsed.success) {
      setError('Bitte gib eine gültige E-Mail-Adresse ein.');
      return;
    }
    setError(null);
    add.mutate(parsed.data.email, {
      onSuccess: (sender) => {
        setDraft(null);
        toast.success(
          sender.confirmed
            ? `${sender.email} ist schon bestätigt.`
            : `Wir haben eine Bestätigungsmail an ${sender.email} geschickt. Der Link gilt 24 Stunden.`
        );
      },
      onError: (err) => setError(addSenderErrorText(err)),
    });
  };

  return (
    <Card>
      <CardContent className="flex flex-col gap-md">
        <div>
          <h2 className="m-0 text-lg font-semibold text-foreground-heading">Absender</h2>
          <p className="m-0 text-sm text-muted-foreground">
            Angenommen werden nur Mails von bestätigten Adressen.
          </p>
        </div>

        {senders.length > 0 && (
          <ul className="m-0 flex list-none flex-col gap-sm p-0">
            {senders.map((sender) => (
              <li key={sender.id} className="flex flex-wrap items-center gap-sm">
                <span
                  id={`sender-${sender.id}`}
                  className="min-w-0 grow basis-full break-all sm:basis-0"
                >
                  {sender.email}
                </span>
                <Badge variant="outline">
                  {sender.confirmed ? 'bestätigt' : 'wartet auf Bestätigung'}
                </Badge>
                {/* Named by the visible address, not by `aria-label`: Sentry records that one. */}
                <Button
                  id={`sender-remove-${sender.id}`}
                  type="button"
                  size="sm"
                  variant="ghost"
                  aria-labelledby={`sender-remove-${sender.id} sender-${sender.id}`}
                  // Not `disabled`: a pending button keeps the focus.
                  aria-disabled={remove.isPending}
                  className="aria-disabled:pointer-events-none aria-disabled:opacity-50"
                  onClick={() => {
                    if (remove.isPending) return;
                    remove.mutate(sender.id, {
                      // The row takes its button with it; the focus moves to the field.
                      onSuccess: () => {
                        inputRef.current?.focus();
                        announce(`Absender ${sender.email} entfernt.`);
                      },
                    });
                  }}
                >
                  Entfernen
                </Button>
              </li>
            ))}
          </ul>
        )}

        <form noValidate onSubmit={handleSubmit}>
          <Label htmlFor="mail-inbox-sender">E-Mail-Adresse</Label>
          <div className="mt-xs flex flex-wrap gap-sm">
            <Input
              ref={inputRef}
              id="mail-inbox-sender"
              type="email"
              autoComplete="email"
              className="min-w-[12rem] flex-1"
              value={value}
              onChange={(event) => {
                setDraft(event.target.value);
                setError(null);
              }}
              aria-invalid={error !== null}
              aria-describedby={error ? ERROR_ID : undefined}
            />
            <Button
              type="submit"
              aria-disabled={add.isPending}
              className="aria-disabled:pointer-events-none aria-disabled:opacity-50"
            >
              Adresse hinzufügen
            </Button>
          </div>
          <FieldError id={ERROR_ID}>{error}</FieldError>
        </form>
      </CardContent>
    </Card>
  );
}
