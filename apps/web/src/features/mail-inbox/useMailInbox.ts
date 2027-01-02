import { type MailInboxMessageSummary } from '@gruenerator/contracts';
import { ApiError, getContractsClient, getGlobalApiClient } from '@gruenerator/shared/api';
import { slugifyName } from '@gruenerator/shared/utils';
import { toast } from '@gruenerator/ui';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { downloadBlob } from '../../utils/downloadFile';
import { invalidateAfterTrashChange } from '../trash/invalidateAfterTrashChange';
import { useTrashUndoToast } from '../trash/trashUndoToast';

export const MAIL_INBOX_PATH = '/mail-eingang';

const MAIL_INBOX_KEY = ['mail-inbox'] as const;

/** Every mutation here words its own failure, so the global toast stays away. */
const SILENT = { silent: true };

export const mailSubject = (subject: string | null): string => subject?.trim() || 'Ohne Betreff';

export const mailSender = (from: string): string => from || 'Unbekannter Absender';

/** The same slug the notification links to (`services/mailInbox/messageSlug.ts`). */
export const mailPath = (mail: Pick<MailInboxMessageSummary, 'subject' | 'slugSuffix'>): string =>
  `${MAIL_INBOX_PATH}/${slugifyName(mail.subject ?? 'mail', 'mail')}-${mail.slugSuffix}`;

const failure = (status: number) => new ApiError(status, 'Aktion fehlgeschlagen.');

export function useMailInboxOverview() {
  return useQuery({
    queryKey: [...MAIL_INBOX_KEY, 'overview'],
    // A sender may have been confirmed in another tab.
    staleTime: 0,
    queryFn: async () => {
      const res = await getContractsClient().mailInbox.overview();
      if (res.status !== 200) throw failure(res.status);
      return res.body;
    },
  });
}

export function useMailMessages() {
  return useInfiniteQuery({
    queryKey: [...MAIL_INBOX_KEY, 'messages'],
    // A rejected mail sends no notification, so every visit asks again.
    staleTime: 0,
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const res = await getContractsClient().mailInbox.messages({
        query: pageParam ? { before: pageParam } : {},
      });
      if (res.status !== 200) throw failure(res.status);
      return res.body;
    },
    getNextPageParam: (last) => last.nextBefore,
  });
}

/** `null`: there is no such mail (any more). */
export function useMailMessage(ref: string) {
  return useQuery({
    queryKey: [...MAIL_INBOX_KEY, 'message', ref],
    queryFn: async () => {
      const res = await getContractsClient().mailInbox.message({ params: { ref } });
      if (res.status === 404) return null;
      if (res.status !== 200) throw failure(res.status);
      return res.body;
    },
  });
}

class AddSenderRefused extends Error {}

const SENDER_CONFLICTS = {
  SENDER_TAKEN: 'Diese Adresse hat schon eine andere Person bestätigt.',
  SENDER_LIMIT: 'Mehr als 10 Absender sind nicht möglich. Entferne zuerst eine Adresse.',
} as const;

export const addSenderErrorText = (error: unknown): string =>
  error instanceof AddSenderRefused
    ? error.message
    : 'Die Adresse konnte nicht hinzugefügt werden. Bitte versuch es noch einmal.';

export function useAddSender() {
  const qc = useQueryClient();
  return useMutation({
    meta: SILENT,
    mutationFn: async (email: string) => {
      const res = await getContractsClient().mailInbox.addSender({ body: { email } });
      if (res.status === 200) return res.body;
      if (res.status === 409) throw new AddSenderRefused(SENDER_CONFLICTS[res.body.code]);
      if (res.status === 429) {
        throw new AddSenderRefused(
          'Zu viele Bestätigungsmails. Bitte versuch es in einer Stunde noch einmal.'
        );
      }
      throw failure(res.status);
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: MAIL_INBOX_KEY }),
  });
}

export function useRemoveSender() {
  const qc = useQueryClient();
  return useMutation({
    meta: SILENT,
    mutationFn: async (id: string) => {
      const res = await getContractsClient().mailInbox.removeSender({ params: { id } });
      if (res.status !== 204) throw failure(res.status);
    },
    onError: () => toast.error('Der Absender konnte nicht entfernt werden.'),
    onSettled: () => void qc.invalidateQueries({ queryKey: MAIL_INBOX_KEY }),
  });
}

export function useReplaceAddress() {
  const qc = useQueryClient();
  return useMutation({
    meta: SILENT,
    mutationFn: async () => {
      const res = await getContractsClient().mailInbox.replaceAddress();
      if (res.status !== 200) throw failure(res.status);
    },
    onSuccess: () => toast.success('Du hast eine neue Adresse.'),
    onError: () => toast.error('Die Adresse konnte nicht geändert werden.'),
    onSettled: () => void qc.invalidateQueries({ queryKey: MAIL_INBOX_KEY }),
  });
}

/** The token comes from the confirm mail; it must not reach a log or a message. */
export function useConfirmSender() {
  const qc = useQueryClient();
  return useMutation({
    meta: SILENT,
    mutationFn: async (token: string) => {
      const res = await getContractsClient().mailInbox.confirmSender({ body: { token } });
      if (res.status !== 200) throw failure(res.status);
      return res.body;
    },
    onSuccess: (sender) => toast.success(`${sender.email} ist jetzt bestätigt.`),
    onError: (error) =>
      toast.error(
        error instanceof ApiError && error.status === 410
          ? 'Der Bestätigungslink ist abgelaufen oder schon verwendet. Füge die Adresse noch einmal hinzu.'
          : 'Die Adresse konnte nicht bestätigt werden. Öffne den Link aus der Mail noch einmal.'
      ),
    onSettled: () => void qc.invalidateQueries({ queryKey: MAIL_INBOX_KEY }),
  });
}

export function useTrashMail() {
  const qc = useQueryClient();
  const showUndo = useTrashUndoToast();
  return useMutation({
    meta: SILENT,
    mutationFn: async (mail: Pick<MailInboxMessageSummary, 'id' | 'subject'>) => {
      const res = await getContractsClient().mailInbox.trashMessage({ params: { id: mail.id } });
      if (res.status !== 204) throw failure(res.status);
    },
    onSuccess: (_data, mail) => {
      invalidateAfterTrashChange(qc, 'mail_inbox_message');
      showUndo({ kind: 'mail_inbox_message', id: mail.id, title: mail.subject });
    },
    onError: () => toast.error('Die Mail konnte nicht gelöscht werden.'),
  });
}

/** Through the API client: it knows the API base and sends the desktop app's token. */
export function useDownloadAttachment() {
  return useMutation({
    meta: SILENT,
    mutationFn: async ({ id, name }: { id: string; name: string }) => {
      const { data } = await getGlobalApiClient().get<Blob>(`/mail-inbox/attachments/${id}`, {
        responseType: 'blob',
      });
      await downloadBlob(data, name);
    },
    onError: () => toast.error('Der Anhang konnte nicht heruntergeladen werden.'),
  });
}
