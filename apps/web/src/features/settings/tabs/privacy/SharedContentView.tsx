import {
  type SharedContentAudience,
  type SharedContentItem,
  type SharedContentKind,
} from '@gruenerator/contracts';
import { getContractsClient, revokeSharedContent } from '@gruenerator/shared/api';
import { Button, toast, useConfirm } from '@gruenerator/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bot,
  BookOpen,
  FileText,
  Globe,
  Lightbulb,
  type LucideIcon,
  MessageSquare,
  Send,
  LayoutTemplate,
  ScrollText,
} from 'lucide-react';

import { SettingsList, SettingsListRow } from '../../components/SettingsListRow';
import { SettingsRowsSkeleton } from '../../components/SettingsSkeleton';

import { DialogLink, formatDay, PrivacySubView } from './PrivacySubView';

import { useAuthStore } from '@/stores/authStore';

const KIND = {
  chat_thread: { label: 'Chat', icon: MessageSquare },
  document: { label: 'Dokument', icon: FileText },
  explainable: { label: 'Explainable', icon: Lightbulb },
  notebook: { label: 'Notebook', icon: BookOpen },
  transfer: { label: 'Datei-Transfer', icon: Send },
  site: { label: 'Website', icon: Globe },
  agent: { label: 'Agent', icon: Bot },
  recipe: { label: 'Rezept', icon: ScrollText },
  template: { label: 'Vorlage', icon: LayoutTemplate },
} satisfies Record<SharedContentKind, { label: string; icon: LucideIcon }>;

const AUDIENCE = {
  link: 'Alle mit dem Link',
  angemeldete: 'Angemeldete mit dem Link',
  oeffentlich: 'Öffentlich',
} satisfies Record<SharedContentAudience, string>;

export const sharedContentQueryKey = (userId: string | undefined) =>
  ['privacy', 'shares', userId] as const;

async function fetchShares() {
  const res = await getContractsClient().privacy.listShares();
  if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
  return res.body;
}

const SharedContentView = ({ onBack }: { onBack: () => void }) => {
  const userId = useAuthStore((s) => s.user?.id);
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const queryKey = sharedContentQueryKey(userId);

  const shares = useQuery({ queryKey, queryFn: fetchShares, enabled: Boolean(userId) });

  const revoke = useMutation({
    mutationFn: revokeSharedContent,
    onSuccess: () => {
      toast.success('Freigabe beendet');
      void queryClient.invalidateQueries({ queryKey });
    },
    onError: () => toast.error('Die Freigabe konnte nicht beendet werden.'),
  });

  const endShare = async (item: SharedContentItem) => {
    const isTransfer = item.kind === 'transfer';
    const ok = await confirm({
      title: isTransfer ? 'Datei-Transfer löschen?' : 'Freigabe beenden?',
      description: isTransfer
        ? `„${item.title}" kommt in den Papierkorb, der Link funktioniert ab sofort nicht mehr.`
        : `„${item.title}" ist danach nur noch für dich sichtbar. Wer den Link hat, kommt nicht mehr hinein.`,
      confirmLabel: isTransfer ? 'Löschen' : 'Freigabe beenden',
    });
    if (ok) revoke.mutate(item);
  };

  const unavailable = shares.data?.unavailable ?? [];
  const items = shares.data?.items ?? [];

  return (
    <PrivacySubView
      title="Geteilte Inhalte"
      onBack={onBack}
      description={
        <p className="m-0">
          Was du in Projekten teilst, siehst du im jeweiligen Projekt. Bilder und Videos aus der{' '}
          <DialogLink to="/studio/mediathek">Mediathek</DialogLink> sind über ihren Link erreichbar,
          solange sie dort liegen.
        </p>
      }
    >
      {shares.isPending ? (
        <SettingsRowsSkeleton />
      ) : shares.isError ? (
        <p role="alert" className="m-0 py-3 text-sm text-red-700 dark:text-red-300">
          Deine Freigaben konnten nicht geladen werden.
        </p>
      ) : (
        <>
          {unavailable.length > 0 && (
            <p role="status" className="m-0 text-sm text-grey-600 dark:text-grey-400">
              Nicht geladen: {unavailable.map((k) => KIND[k].label).join(', ')}. Versuch es später
              noch einmal.
            </p>
          )}
          <SettingsList isEmpty={items.length === 0} empty="Du teilst gerade nichts.">
            {items.map((item) => {
              const { label, icon: Icon } = KIND[item.kind];
              const day = formatDay(item.changedAt);
              return (
                <SettingsListRow
                  key={`${item.kind}:${item.id}`}
                  mark={<Icon className="h-4 w-4" />}
                  name={item.url ? <DialogLink to={item.url}>{item.title}</DialogLink> : item.title}
                  meta={[label, AUDIENCE[item.audience], day && `geändert ${day}`]
                    .filter(Boolean)
                    .join(' · ')}
                  actions={
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={revoke.isPending && revoke.variables === item}
                      onClick={() => void endShare(item)}
                    >
                      {item.kind === 'transfer' ? 'Löschen' : 'Freigabe beenden'}
                    </Button>
                  }
                />
              );
            })}
          </SettingsList>
        </>
      )}
    </PrivacySubView>
  );
};

export default SharedContentView;
