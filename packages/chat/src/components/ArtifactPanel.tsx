'use client';

import {
  ARTIFACT_PANEL_MESSAGE_SOURCE,
  type ArtifactExportFormat,
  type ArtifactPanelCommand,
} from '@gruenerator/contracts';
import { subtypeToArtifactKind } from '@gruenerator/shared/docs';
import { Button } from '@gruenerator/ui';
import { ExternalLink, Share } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef } from 'react';

import { downloadBlob } from '../lib/downloadBlob';
import { notifyError } from '../lib/notify';
import { HIGHLIGHT_REQUEST_TTL_MS, useArtifactLiveStore } from '../stores/artifactLiveStore';
import { useChatConfigStore } from '../stores/chatConfigStore';

import { refreshDocumentTitle } from './artifact-panel/artifactActions';
import { ArtifactPanelHeader } from './artifact-panel/ArtifactPanelHeader';
import { useArtifactSwitcherMenu } from './artifact-panel/ArtifactSwitcherMenu';
import { openPdfInNewTab } from './artifact-panel/openPdfInNewTab';
import { artifactPanelKind } from './artifact-panel/panelKind';
import { PdfArtifactView } from './artifact-panel/PdfArtifactView';
import { BrowserSessionView } from './BrowserSessionView';
import { ResearchLogView } from './ResearchLogView';

/**
 * Namespaced postMessage type the docked document iframe listens for (see
 * SheetsEditorPage's embedded-mode listener). Same-origin only — the iframe is
 * always our own `/office/:id` route, never third-party.
 */
const EDITOR_OPS_MESSAGE_SOURCE = ARTIFACT_PANEL_MESSAGE_SOURCE;

// Sandbox + CSP, honestly: `sandbox="allow-scripts"` WITHOUT allow-same-origin
// keeps the iframe on an opaque/null origin — scripts DO run, but they cannot
// reach `window.parent`, cookies, or our origin's storage. The CSP closes the
// remaining network exits: connect-src 'none' (no fetch/XHR/WebSocket) and
// img-src limited to `data:` — no `https:`, because an arbitrary HTTPS GET via
// an <img> beacon would let a script exfiltrate artifact content. NOT blocked:
// the iframe can still navigate itself via plain links (sandbox permits
// self-navigation), which leaks at most the clicked URL, not page content.
const ARTIFACT_CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'";

/** Document previews go into a NON-sandboxed same-origin iframe, so only
 *  server-built relative `/office/:id` paths may ever reach it. Resolved
 *  through the real URL parser instead of char checks, so every alias the
 *  parser accepts for "another host" (`//`, `/\`, embedded tabs/newlines,
 *  schemes) fails the same-origin comparison. */
const isRelativeUrl = (url: string) => {
  if (!url.startsWith('/')) return false;
  try {
    return new URL(url, window.location.origin).origin === window.location.origin;
  } catch {
    return false;
  }
};

/** Adds `embedded=true` before any #fragment; stays relative. */
function withEmbeddedFlag(url: string): string {
  try {
    const u = new URL(url, window.location.origin);
    u.searchParams.set('embedded', 'true');
    return u.origin === window.location.origin ? `${u.pathname}${u.search}${u.hash}` : url;
  } catch {
    return url;
  }
}

/**
 * Docked right-rail view of the active artifact. Two variants:
 *  - generic HTML/SVG the model authored — mirrors SharepicArtifactPanel's
 *    docking UX, rendered inside a sandboxed iframe that allows inline
 *    scripts (`sandbox="allow-scripts"`, deliberately without
 *    `allow-same-origin`) so live/interactive artifacts work — see the
 *    ARTIFACT_CSP comment for what that combination does and doesn't block.
 *  - a generated document (sheet/presentation/doc) — a plain, unsandboxed
 *    iframe at its own `/office/:id` editor route, same origin as the app.
 * Renders nothing while no artifact is active; hosts decide where to dock it.
 */
export function ArtifactPanel({
  className,
  compact = false,
}: {
  className?: string;
  compact?: boolean;
}) {
  const active = useArtifactLiveStore((s) => s.activeArtifact);
  const openArtifactShare = useChatConfigStore((s) => s.openArtifactShare);
  const isDocument = active?.type === 'document';
  const isPdf = isDocument && subtypeToArtifactKind(active.subtype) === 'pdf';
  // Share targets are collaborative documents; a PDF asset or an explainable
  // page has none, so its menu must not offer one.
  const isShareable =
    isDocument && !isPdf && subtypeToArtifactKind(active.subtype) !== 'explainable';
  const isResearchLog = active?.type === 'research_log';
  const isBrowserSession = active?.type === 'browser_session';
  const documentIframeRef = useRef<HTMLIFrameElement>(null);

  // Tell the cards a panel exists — without one, "öffnen" writes to the store
  // and nothing visible happens, so they fall back to a plain link.
  useEffect(() => {
    useArtifactLiveStore.getState().setPanelMounted(true);
    return () => useArtifactLiveStore.getState().setPanelMounted(false);
  }, []);

  // Relay `editor_operations` (planned by a chat-driven edit, e.g. edit_sheet)
  // into the docked document iframe — a separate JS realm the outer page's SSE
  // stream can't reach directly. Registering into the SAME useChatConfigStore
  // instance parseSSEStream reads from means: sheet open here → relayed via
  // postMessage; nothing docked (or docked on something else) → falls through
  // to parseSSEStream's existing "no handler registered" warning, unchanged.
  const activeDocumentId = active?.type === 'document' ? active.documentId : null;
  useEffect(() => {
    if (!activeDocumentId) return;
    return useChatConfigStore.getState().registerEditorOpsHandler(activeDocumentId, (payload) => {
      documentIframeRef.current?.contentWindow?.postMessage(
        { source: EDITOR_OPS_MESSAGE_SOURCE, payload },
        window.location.origin
      );
    });
  }, [activeDocumentId]);

  // Escape leaves fullscreen (ArtifactPanelHeader listens on our document),
  // but keys typed into the docked editor stay in the iframe's realm. The
  // iframe is our own same-origin route, so listen on its window directly —
  // after the editor's own handlers, which mark a used Escape (closing a menu)
  // with preventDefault. Re-attached on every load: the frame may navigate.
  const detachEscapeRef = useRef<(() => void) | null>(null);
  // Whether the docked iframe has loaded: a command posted before is lost.
  const iframeLoadedRef = useRef(false);
  const activeDocumentIdRef = useRef<string | null>(null);
  const postPendingHighlight = useCallback(() => {
    const request = useArtifactLiveStore.getState().highlightRequest;
    if (!request) return;
    if (Date.now() - request.nonce > HIGHLIGHT_REQUEST_TTL_MS) {
      useArtifactLiveStore.getState().clearHighlightRequest();
      return;
    }
    if (request.documentId !== activeDocumentIdRef.current) return;
    // Not loaded yet: keep the request, onDocumentLoad posts it.
    if (!iframeLoadedRef.current) return;
    const command: ArtifactPanelCommand = {
      source: ARTIFACT_PANEL_MESSAGE_SOURCE,
      command: 'highlight_passages',
      passages: request.passages,
    };
    documentIframeRef.current?.contentWindow?.postMessage(command, window.location.origin);
    useArtifactLiveStore.getState().clearHighlightRequest();
  }, []);
  const onDocumentLoad = useCallback(() => {
    iframeLoadedRef.current = true;
    postPendingHighlight();
    detachEscapeRef.current?.();
    detachEscapeRef.current = null;
    const win = documentIframeRef.current?.contentWindow;
    if (!win) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      const store = useArtifactLiveStore.getState();
      if (store.expanded) store.setExpanded(false);
    };
    try {
      win.addEventListener('keydown', onKeyDown);
    } catch {
      return; // navigated off-origin: nothing to listen to
    }
    detachEscapeRef.current = () => win.removeEventListener('keydown', onKeyDown);
  }, [postPendingHighlight]);
  const documentFrameKey = active?.type === 'document' ? active.url : null;
  useEffect(() => {
    const iframe = documentIframeRef.current;
    if (!documentFrameKey || !iframe) return;
    iframeLoadedRef.current = false;
    iframe.addEventListener('load', onDocumentLoad);
    return () => {
      iframe.removeEventListener('load', onDocumentLoad);
      detachEscapeRef.current?.();
      detachEscapeRef.current = null;
    };
  }, [documentFrameKey, onDocumentLoad]);

  // Wrap the artifact in a minimal, self-contained HTML document. SVG is
  // centered; HTML is rendered as-is. The document is fed via srcDoc into the
  // sandboxed iframe above; the CSP meta tag is the actual script/network
  // fence, not the sandbox attribute alone. Document previews skip this
  // entirely — they iframe the real (same-origin, trusted) editor route.
  const srcDoc = useMemo(() => {
    if (
      !active ||
      active.type === 'document' ||
      active.type === 'research_log' ||
      active.type === 'browser_session'
    )
      return '';
    const body =
      active.type === 'svg'
        ? `<div style="display:flex;align-items:center;justify-content:center;min-height:100vh;padding:12px;box-sizing:border-box">${active.content}</div>`
        : active.content;
    // No <base target="_blank">: link navigation/window.open still has no
    // same-origin browsing context to escape into, so it would be a dead,
    // misleading attribute.
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${ARTIFACT_CSP}"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;padding:0;font-family:system-ui,sans-serif;color:#1a1a1a}img,svg{max-width:100%;height:auto}</style></head><body>${body}</body></html>`;
  }, [active]);

  // The editor lives in the iframe (docx/xlsx/pdf come out of the live editor,
  // not the server), so exporting is a command to it, same origin only.
  const requestDocumentExport = useCallback((format: ArtifactExportFormat) => {
    const command: ArtifactPanelCommand = {
      source: ARTIFACT_PANEL_MESSAGE_SOURCE,
      command: 'export',
      format,
    };
    documentIframeRef.current?.contentWindow?.postMessage(command, window.location.origin);
  }, []);

  // A confirmed chat edit (edit_doc_text card) marks what it changed in the
  // docked editor. Only for the document that is open here; otherwise dropped.
  const highlightRequest = useArtifactLiveStore((s) => s.highlightRequest);
  useEffect(() => {
    useArtifactLiveStore.getState().setPanelDocumentId(activeDocumentId);
    return () => useArtifactLiveStore.getState().setPanelDocumentId(null);
  }, [activeDocumentId]);
  useEffect(() => {
    activeDocumentIdRef.current = activeDocumentId;
    if (!highlightRequest) return;
    // Another document than the docked one: nobody can mark it, drop the request.
    if (highlightRequest.documentId !== activeDocumentId) {
      useArtifactLiveStore.getState().clearHighlightRequest();
      return;
    }
    postPendingHighlight();
  }, [highlightRequest, activeDocumentId, postPendingHighlight]);

  // The card's title may predate a rename: read the current one once per document.
  const activeSubtype = active?.type === 'document' ? active.subtype : null;
  useEffect(() => {
    if (!activeDocumentId || activeSubtype === null) return;
    const kind = subtypeToArtifactKind(activeSubtype);
    // Docs, sheets and chat decks (subtype canvas) all carry their title on the
    // collaborative document, so the same read serves all three.
    if (kind !== 'doc' && kind !== 'sheet' && activeSubtype !== 'canvas') return;
    void refreshDocumentTitle(activeDocumentId);
  }, [activeDocumentId, activeSubtype]);

  // After a rename the editor in the iframe still holds the old title (and names
  // its export files after it): tell it to re-read. Fires on title changes of
  // the same document only, never on opening one.
  const activeTitle = active?.type === 'document' ? active.title : null;
  const lastTitleRef = useRef<{ id: string; title: string } | null>(null);
  useEffect(() => {
    const prev = lastTitleRef.current;
    lastTitleRef.current =
      activeDocumentId && activeTitle !== null
        ? { id: activeDocumentId, title: activeTitle }
        : null;
    if (!prev || !activeDocumentId || prev.id !== activeDocumentId || prev.title === activeTitle) {
      return;
    }
    const command: ArtifactPanelCommand = {
      source: ARTIFACT_PANEL_MESSAGE_SOURCE,
      command: 'refresh_meta',
    };
    documentIframeRef.current?.contentWindow?.postMessage(command, window.location.origin);
  }, [activeDocumentId, activeTitle]);

  const switcherMenu = useArtifactSwitcherMenu(
    active?.id ?? '',
    isDocument,
    // Only a document that renders in the iframe can answer the command.
    active?.type === 'document' && isRelativeUrl(active.url) ? requestDocumentExport : undefined
  );

  if (!active) return null;

  const close = () => useArtifactLiveStore.getState().setActiveArtifact(null);

  const download = () => {
    if (
      active.type === 'document' ||
      active.type === 'research_log' ||
      active.type === 'browser_session'
    )
      return;
    const mime = active.type === 'svg' ? 'image/svg+xml' : 'text/html';
    const ext = active.type === 'svg' ? 'svg' : 'html';
    const blob = new Blob([active.content], { type: mime });
    void downloadBlob(blob, `${active.title || 'artefakt'}.${ext}`);
  };

  // The docked panel is a glance-sized preview, not the full workspace — the
  // editor's own topbar (title/back/share) is redundant with the header this
  // panel already renders below. `embedded=true` is the editor pages' own
  // opt-in to drop that chrome (see DocsEditorPage's `isEmbedded`); the "open
  // in new tab" link deliberately omits it so the full editor is one click
  // away.
  const embeddedUrl = isDocument ? withEmbeddedFlag(active.url) : '';

  return (
    <aside
      className={
        className ??
        'flex w-[var(--gr-artifact-panel-width,24rem)] shrink-0 flex-col overflow-hidden border-l border-border bg-background-alt'
      }
      aria-label={`Aktives Artefakt: ${active.title}`}
    >
      <ArtifactPanelHeader
        kind={artifactPanelKind(active)}
        title={active.title}
        menu={switcherMenu}
        primaryAction={
          isDocument || isResearchLog || isBrowserSession ? null : (
            <Button variant="brand" size="brand-sm" onClick={download}>
              Herunterladen
            </Button>
          )
        }
        actions={
          isDocument
            ? [
                ...(openArtifactShare && isShareable
                  ? [
                      {
                        id: 'share',
                        label: 'Teilen',
                        icon: Share,
                        onSelect: () =>
                          openArtifactShare({
                            kind: 'document' as const,
                            documentId: active.documentId,
                            title: active.title,
                            subtype: active.subtype,
                          }),
                      },
                    ]
                  : []),
                isPdf
                  ? {
                      id: 'newtab',
                      label: 'In neuem Tab öffnen',
                      icon: ExternalLink,
                      onSelect: () =>
                        void openPdfInNewTab(active.url).then(
                          (ok) => !ok && notifyError('PDF nicht mehr verfügbar')
                        ),
                    }
                  : {
                      id: 'newtab',
                      label: 'In neuem Tab öffnen',
                      icon: ExternalLink,
                      href: active.url,
                    },
              ]
            : []
        }
        compact={compact}
        onClose={close}
      />

      {/* `bg-white` is right for the two iframe cases — they render their own
          untuned document and need a neutral sheet under it. The research log is
          our own React on theme tokens, so it must sit on the theme's ground or
          `text-foreground` turns light-on-white in dark mode. Same for the
          browser session view. */}
      <div
        className={`flex-1 overflow-hidden ${isResearchLog || isBrowserSession ? 'bg-background' : 'bg-white'}`}
      >
        {isResearchLog ? (
          <ResearchLogView artifact={active} />
        ) : isBrowserSession ? (
          <BrowserSessionView artifact={active} />
        ) : isPdf && isDocument ? (
          <PdfArtifactView url={active.url} title={active.title} />
        ) : isDocument ? (
          isRelativeUrl(active.url) ? (
            <iframe
              ref={documentIframeRef}
              title={active.title}
              src={embeddedUrl}
              className="h-full w-full border-0"
            />
          ) : (
            <p className="p-4 text-sm text-foreground-muted">
              <a
                href={active.url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary underline"
              >
                Dokument in neuem Tab öffnen
              </a>
            </p>
          )
        ) : (
          <iframe
            title={active.title}
            srcDoc={srcDoc}
            sandbox="allow-scripts"
            className="h-full w-full border-0"
          />
        )}
      </div>
    </aside>
  );
}
