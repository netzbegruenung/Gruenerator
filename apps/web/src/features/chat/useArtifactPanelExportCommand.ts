import { artifactPanelCommandSchema, type ArtifactExportFormat } from '@gruenerator/contracts';
import { useEffect, useRef } from 'react';

type ExportHandlers = Partial<Record<ArtifactExportFormat, (() => void | Promise<void>) | null>>;

/**
 * Receiver for the chat panel's „Exportieren“ menu, for editors docked in it
 * (`enabled` = inline embed). A format this editor does not own (absent key) is
 * ignored; an owned format whose handler is `null` — the editor is still loading
 * — says so instead of doing nothing. Messages from other origins never run.
 */
export function useArtifactPanelExportCommand(enabled: boolean, handlers: ExportHandlers): void {
  const handlersRef = useRef(handlers);
  useEffect(() => {
    handlersRef.current = handlers;
  });

  useEffect(() => {
    if (!enabled) return;
    const onMessage = (event: MessageEvent) => {
      // Only the chat page that embeds this editor may command it.
      if (event.origin !== window.location.origin || event.source !== window.parent) return;
      const command = artifactPanelCommandSchema.safeParse(event.data);
      if (!command.success) return;
      const handler = handlersRef.current[command.data.format];
      if (handler === undefined) return;
      void (async () => {
        const { toast } = await import('sonner');
        if (!handler) {
          toast.error('Export noch nicht möglich');
          return;
        }
        try {
          await handler();
        } catch (error) {
          console.error('Export failed:', error);
          toast.error('Export fehlgeschlagen');
        }
      })();
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [enabled]);
}
