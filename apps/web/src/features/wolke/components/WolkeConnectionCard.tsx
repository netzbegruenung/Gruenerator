import { Button, Switch, useConfirm } from '@gruenerator/ui';
import {
  useDeleteShareLink,
  useSetShareLinkMcpEnabled,
  useSetShareLinkWriteEnabled,
  useTestConnection,
  useUpdateShareLinkPassword,
  connectionErrorMessage,
  generateDisplayName,
  parseShareLink,
  WolkeFolderBrowser,
  type ShareLink,
} from '@gruenerator/wolke';
import { useState, useMemo, type FormEvent } from 'react';
import { FiChevronDown, FiExternalLink, FiLock, FiTrash2, FiUsers, FiWifi } from 'react-icons/fi';

import ShareWolkeLinkDialog from './ShareWolkeLinkDialog';

import SettingsListRow, { ROW_TEXT_INDENT } from '@/features/settings/components/SettingsListRow';
import { cn } from '@/utils/cn';

interface WolkeConnectionCardProps {
  shareLink: ShareLink;
  onSuccess?: (message: string) => void;
  onError?: (message: string) => void;
}

const WolkeConnectionCard = ({ shareLink, onSuccess, onError }: WolkeConnectionCardProps) => {
  const [expanded, setExpanded] = useState(false);
  const confirm = useConfirm();
  const [shareDialogOpen, setShareDialogOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [newPassword, setNewPassword] = useState('');

  const deleteMutation = useDeleteShareLink();
  const testMutation = useTestConnection();
  const passwordMutation = useUpdateShareLinkPassword();
  const mcpMutation = useSetShareLinkMcpEnabled();
  const writeMutation = useSetShareLinkWriteEnabled();

  const parsed = useMemo(
    () => (shareLink.share_link ? parseShareLink(shareLink.share_link) : null),
    [shareLink.share_link]
  );
  const displayName = useMemo(() => generateDisplayName(shareLink), [shareLink]);
  const hostname = parsed?.baseUrl.replace(/^https?:\/\//, '') ?? 'Unbekannter Host';
  const dateAdded = shareLink.created_at
    ? new Date(shareLink.created_at).toLocaleDateString('de-DE')
    : null;

  const handleTest = async () => {
    try {
      // Per Id: der Server prüft mit dem gespeicherten Passwort.
      const result = await testMutation.mutateAsync({ shareLinkId: shareLink.id });
      if (result.success) {
        onSuccess?.('Verbindung erfolgreich getestet!');
      } else {
        // Nicht `result.message` — das ist der englische Maschinenstring des
        // Backends; der errorCode trägt die deutsche, handlungsleitende Fassung.
        onError?.('Verbindungstest fehlgeschlagen: ' + connectionErrorMessage(result.errorCode));
      }
    } catch (error) {
      onError?.('Fehler beim Testen: ' + (error instanceof Error ? error.message : String(error)));
    }
  };

  /**
   * Speichern und gleich mit dem neuen Passwort prüfen: ein falsches Passwort
   * soll hier auffallen, nicht erst beim nächsten Lesen im Chat.
   */
  const savePassword = async (password: string | null) => {
    try {
      await passwordMutation.mutateAsync({ id: shareLink.id, password });
      setPasswordOpen(false);
      setNewPassword('');
      if (!password) {
        onSuccess?.('Passwort entfernt.');
        return;
      }
      const result = await testMutation.mutateAsync({ shareLinkId: shareLink.id });
      if (result.success) {
        onSuccess?.('Passwort gespeichert, die Verbindung steht.');
      } else {
        onError?.('Passwort gespeichert, aber: ' + connectionErrorMessage(result.errorCode));
      }
    } catch (error) {
      onError?.(
        'Fehler beim Speichern: ' + (error instanceof Error ? error.message : String(error))
      );
    }
  };

  const handlePasswordSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (newPassword) void savePassword(newPassword);
  };

  const handleMcpChange = async (enabled: boolean) => {
    try {
      await mcpMutation.mutateAsync({ id: shareLink.id, enabled });
      onSuccess?.(
        enabled
          ? 'Der Ordner ist jetzt über MCP abrufbar.'
          : 'Der Ordner ist nicht mehr über MCP abrufbar.'
      );
    } catch (error) {
      onError?.(
        'Fehler beim Speichern: ' + (error instanceof Error ? error.message : String(error))
      );
    }
  };

  const handleWriteChange = async (enabled: boolean) => {
    try {
      await writeMutation.mutateAsync({ id: shareLink.id, enabled });
      onSuccess?.(
        enabled
          ? 'Der Grünerator darf in diesem Ordner jetzt ablegen und umsortieren.'
          : 'Der Grünerator liest diesen Ordner nur noch.'
      );
    } catch (error) {
      onError?.(error instanceof Error ? error.message : String(error));
    }
  };

  const handleDelete = async () => {
    const confirmed = await confirm({
      title: `Verbindung zu „${displayName}“ entfernen?`,
      description:
        'Die Dateien bleiben in der Wolke. Projekte verlieren den Zugriff über diese Verbindung.',
      confirmLabel: 'Entfernen',
    });
    if (!confirmed) return;

    try {
      await deleteMutation.mutateAsync(shareLink.id);
      onSuccess?.('Verbindung entfernt.');
    } catch (error) {
      onError?.(
        'Fehler beim Entfernen: ' + (error instanceof Error ? error.message : String(error))
      );
    }
  };

  return (
    <SettingsListRow
      mark={displayName.charAt(0).toUpperCase()}
      name={
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={expanded ? `wolke-files-${shareLink.id}` : undefined}
          onClick={() => setExpanded((v) => !v)}
          className="flex max-w-full items-center gap-xs rounded text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-500"
        >
          <FiChevronDown
            aria-hidden
            className={cn(
              'h-4 w-4 shrink-0 text-grey-400 transition-transform duration-200 dark:text-grey-500',
              !expanded && '-rotate-90'
            )}
          />
          <span className="truncate">{displayName}</span>
        </button>
      }
      badge={{
        label: shareLink.is_active ? 'Aktiv' : 'Inaktiv',
        tone: shareLink.is_active ? 'primary' : 'neutral',
      }}
      meta={[hostname, shareLink.has_password ? 'passwortgeschützt' : null, dateAdded]
        .filter(Boolean)
        .join(' · ')}
      actions={
        <>
          <Button
            variant="ghost"
            size="icon"
            className="h-9 w-9 pointer-coarse:size-11"
            onClick={handleTest}
            disabled={testMutation.isPending || !shareLink.is_active}
            title="Verbindung testen"
            aria-label="Verbindung testen"
          >
            <FiWifi className={cn('w-4 h-4', testMutation.isPending && 'animate-pulse')} />
          </Button>

          <Button
            variant="ghost"
            size="icon"
            className="h-9 w-9 pointer-coarse:size-11"
            onClick={() => setPasswordOpen((v) => !v)}
            aria-expanded={passwordOpen}
            aria-controls={passwordOpen ? `wolke-password-${shareLink.id}` : undefined}
            title={shareLink.has_password ? 'Passwort ändern' : 'Passwort eintragen'}
            aria-label={shareLink.has_password ? 'Passwort ändern' : 'Passwort eintragen'}
          >
            <FiLock className="w-4 h-4" />
          </Button>

          {shareLink.share_link && (
            <Button
              variant="ghost"
              size="icon"
              className="h-9 w-9 pointer-coarse:size-11"
              onClick={() => window.open(shareLink.share_link, '_blank')}
              title="In Nextcloud öffnen"
              aria-label="In Nextcloud öffnen"
            >
              <FiExternalLink className="w-4 h-4" />
            </Button>
          )}

          <Button
            variant="ghost"
            size="icon"
            className="h-9 w-9 pointer-coarse:size-11"
            onClick={() => setShareDialogOpen(true)}
            title="Mit Projekt teilen"
            aria-label="Mit Projekt teilen"
          >
            <FiUsers className="w-4 h-4" />
          </Button>

          <Button
            variant="ghost"
            size="icon"
            className="h-9 w-9 pointer-coarse:size-11"
            onClick={handleDelete}
            disabled={deleteMutation.isPending}
            title="Verbindung entfernen"
            aria-label={`Verbindung zu „${displayName}“ entfernen`}
          >
            <FiTrash2 className="w-4 h-4" />
          </Button>
        </>
      }
    >
      <div className={cn(ROW_TEXT_INDENT, 'flex items-center justify-between gap-sm')}>
        <label
          htmlFor={`wolke-mcp-${shareLink.id}`}
          className="text-[13px] text-grey-600 dark:text-grey-400"
        >
          <span className="text-foreground">Über MCP abrufbar</span> · Claude, ChatGPT und andere
          KI-Apps dürfen diesen Ordner über deinen Grünerator-Zugang lesen.
        </label>
        <Switch
          id={`wolke-mcp-${shareLink.id}`}
          checked={shareLink.mcp_enabled === true}
          disabled={mcpMutation.isPending}
          onCheckedChange={(checked) => void handleMcpChange(checked)}
        />
      </div>
      <div className={cn(ROW_TEXT_INDENT, 'flex items-center justify-between gap-sm')}>
        <label
          htmlFor={`wolke-write-${shareLink.id}`}
          className="text-[13px] text-grey-600 dark:text-grey-400"
        >
          <span className="text-foreground">Grünerator darf hier ablegen und umsortieren</span> ·
          Neue Ordner und Dateien legt er direkt an, Umbenennen und Verschieben fragt er vorher.
          Gelöscht oder überschrieben wird nie. Braucht einen Link mit „Bearbeiten erlauben“.
        </label>
        <Switch
          id={`wolke-write-${shareLink.id}`}
          checked={shareLink.write_enabled === true}
          disabled={writeMutation.isPending}
          onCheckedChange={(checked) => void handleWriteChange(checked)}
        />
      </div>
      {passwordOpen && (
        <form
          id={`wolke-password-${shareLink.id}`}
          onSubmit={handlePasswordSubmit}
          className="flex flex-wrap items-center gap-sm pb-sm"
        >
          <input
            type="password"
            autoComplete="new-password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder={shareLink.has_password ? 'Neues Passwort' : 'Passwort der Freigabe'}
            aria-label="Passwort der Freigabe"
            disabled={passwordMutation.isPending}
            className="min-w-0 flex-1 rounded-lg border border-grey-200 bg-background px-sm py-xs text-sm focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500/30 dark:border-grey-700"
          />
          <Button type="submit" size="sm" disabled={!newPassword || passwordMutation.isPending}>
            Speichern
          </Button>
          {shareLink.has_password && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={passwordMutation.isPending}
              onClick={() => void savePassword(null)}
            >
              Entfernen
            </Button>
          )}
        </form>
      )}
      {expanded && (
        <div id={`wolke-files-${shareLink.id}`} className="pb-sm">
          <WolkeFolderBrowser shareLinkId={shareLink.id} shareLinkUrl={shareLink.share_link} />
        </div>
      )}
      <ShareWolkeLinkDialog
        shareLinkId={shareLink.id}
        displayName={displayName}
        open={shareDialogOpen}
        onOpenChange={setShareDialogOpen}
        onSuccess={onSuccess}
        onError={onError}
      />
    </SettingsListRow>
  );
};

export default WolkeConnectionCard;
