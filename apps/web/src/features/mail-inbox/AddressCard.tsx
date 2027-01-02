import { Button, Card, CardContent, CopyLinkRow, useConfirm } from '@gruenerator/ui';

import { useReplaceAddress } from './useMailInbox';

export default function AddressCard({ address }: { address: string }) {
  const replace = useReplaceAddress();
  const confirm = useConfirm();

  const handleReplace = async () => {
    if (replace.isPending) return;
    const ok = await confirm({
      title: 'Adresse ändern?',
      description: 'Die alte Adresse nimmt danach keine Mails mehr an.',
      confirmLabel: 'Adresse ändern',
    });
    if (ok) replace.mutate();
  };

  return (
    <Card>
      <CardContent className="flex flex-col gap-sm">
        <h2 className="m-0 text-lg font-semibold text-foreground-heading">Deine Adresse</h2>
        <CopyLinkRow
          value={address}
          inputLabel="Deine Mail-Eingang-Adresse"
          copyLabel="Kopieren"
          copiedLabel="Kopiert"
        />
        <p className="m-0 text-sm text-muted-foreground">
          Leite einzelne Mails von Hand an diese Adresse weiter. Automatische Weiterleitungen werden
          nicht angenommen.
        </p>
        <div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-disabled={replace.isPending}
            className="aria-disabled:pointer-events-none aria-disabled:opacity-50"
            onClick={() => void handleReplace()}
          >
            Adresse ändern
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
