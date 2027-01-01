import { type ChatAttachmentItem } from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { Button, toast, useConfirm } from '@gruenerator/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Paperclip, Trash2 } from 'lucide-react';

import { SettingsList, SettingsListRow } from '../../components/SettingsListRow';
import { SettingsRowsSkeleton } from '../../components/SettingsSkeleton';

import { DialogLink, formatDay, PrivacySubView } from './PrivacySubView';

import { CURRENT_PRODUCT, IS_GRUENERATOR } from '@/config/product';
import { useAuthStore } from '@/stores/authStore';
import { formatFileSize } from '@/utils/formatFileSize';

async function fetchAttachments() {
  const res = await getContractsClient().privacy.listAttachments();
  if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
  return res.body.attachments;
}

async function deleteAttachment(id: string) {
  const res = await getContractsClient().privacy.deleteAttachment({ params: { id } });
  if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
}

const UploadedFilesView = ({ onBack }: { onBack: () => void }) => {
  const userId = useAuthStore((s) => s.user?.id);
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const queryKey = ['privacy', 'attachments', userId] as const;

  const files = useQuery({ queryKey, queryFn: fetchAttachments, enabled: Boolean(userId) });

  const remove = useMutation({
    mutationFn: deleteAttachment,
    onSuccess: () => {
      toast.success('Datei gelöscht');
      void queryClient.invalidateQueries({ queryKey });
    },
    onError: () => toast.error('Die Datei konnte nicht gelöscht werden.'),
  });

  const askDelete = async (file: ChatAttachmentItem) => {
    const ok = await confirm({
      title: 'Datei löschen?',
      description: `„${file.name}" und ihr ausgelesener Text werden endgültig gelöscht. Was ${IS_GRUENERATOR ? 'der Grünerator' : CURRENT_PRODUCT.name} daraus schon geantwortet hat, bleibt im Chat stehen.`,
    });
    if (ok) remove.mutate(file.id);
  };

  const list = files.data ?? [];

  return (
    <PrivacySubView
      title="Hochgeladene Dateien"
      onBack={onBack}
      description={
        <p className="m-0">
          Dateien, die du in Chats angehängt hast. Beim Löschen verschwinden die Datei und ihr
          ausgelesener Text, Antworten im Chat bleiben stehen. Bilder und Videos verwaltest du in
          der <DialogLink to="/studio/mediathek">Mediathek</DialogLink>, Dokumente in deinen
          Notebooks. Anhänge von Chats im Papierkorb stehen nicht hier, sie gehen mit dem Chat.
        </p>
      }
    >
      {files.isPending ? (
        <SettingsRowsSkeleton />
      ) : files.isError ? (
        <p role="alert" className="m-0 py-3 text-sm text-red-700 dark:text-red-300">
          Deine Dateien konnten nicht geladen werden.
        </p>
      ) : (
        <SettingsList isEmpty={list.length === 0} empty="Du hast noch keine Dateien angehängt.">
          {list.map((file) => {
            const day = formatDay(file.createdAt);
            return (
              <SettingsListRow
                key={file.id}
                mark={<Paperclip className="h-4 w-4" />}
                name={file.name}
                meta={
                  <>
                    {[formatFileSize(file.sizeBytes), day].filter(Boolean).join(' · ')}
                    {file.threadUrl && (
                      <>
                        {' · '}
                        <DialogLink to={file.threadUrl}>
                          {file.threadTitle || 'Chat öffnen'}
                        </DialogLink>
                      </>
                    )}
                  </>
                }
                actions={
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`${file.name} löschen`}
                    disabled={remove.isPending && remove.variables === file.id}
                    onClick={() => void askDelete(file)}
                  >
                    <Trash2 aria-hidden="true" className="h-4 w-4" />
                  </Button>
                }
              />
            );
          })}
        </SettingsList>
      )}
    </PrivacySubView>
  );
};

export default UploadedFilesView;
