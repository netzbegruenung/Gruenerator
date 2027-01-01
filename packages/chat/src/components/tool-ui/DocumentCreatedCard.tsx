import { ARTIFACT_TYPE_META, subtypeToArtifactKind } from '@gruenerator/shared/docs';
import { ArrowRight, ExternalLink } from 'lucide-react';
import { memo, useState } from 'react';

import { notifyError } from '../../lib/notify';
import { useArtifactLiveStore } from '../../stores/artifactLiveStore';
import { openPdfInNewTab } from '../artifact-panel/openPdfInNewTab';

import type { DocumentCreatedData } from '../../types/messageMetadata';

/** Without a docked panel (other assistant chats) the PDF opens in a new tab —
 *  the fetch/blob logic lives in `openPdfInNewTab`. */
function PdfOpenButton({ document, label }: { document: DocumentCreatedData; label: string }) {
  const [unavailable, setUnavailable] = useState(false);

  if (unavailable) {
    return (
      <span className="text-xs text-foreground-muted flex-shrink-0">PDF nicht mehr verfügbar</span>
    );
  }
  return (
    <button
      type="button"
      onClick={() => void openPdfInNewTab(document.url).then((ok) => !ok && setUnavailable(true))}
      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-full bg-primary-600 text-white hover:bg-primary-600/90 transition-colors flex-shrink-0"
    >
      {label} öffnen
      <ExternalLink className="h-3.5 w-3.5" />
    </button>
  );
}

export const DocumentCreatedCard = memo(function DocumentCreatedCard({
  document,
}: {
  document: DocumentCreatedData;
}) {
  // The kind drives icon, accent and wording alike, so a new artifact type is
  // one registry entry rather than three ternaries drifting apart. The raw
  // subtype used to be printed here, which surfaced 'blank' to users.
  const kind = subtypeToArtifactKind(document.subtype);
  const meta = ARTIFACT_TYPE_META[kind];
  const Icon = meta.Icon;
  // The docked ArtifactPanel is only mounted on /chat; this card also renders
  // in the Sheets/Docs/Presentations assistant chats. Writing to the store
  // there would do nothing visible, so the primary action degrades to the old
  // plain link when no panel is around to react.
  const panelMounted = useArtifactLiveStore((s) => s.panelMounted);
  return (
    <div className="my-5 max-w-md rounded-xl border border-border bg-background px-4 py-3">
      {/* Umbrechend, weil der Aktionsknopf nicht schrumpfen kann: auf einer Zeile
          bleiben dem Titel auf dem Handy 56 px (bei 320 px Viewport 0 px), er
          verschwindet also praktisch. Umgebrochen rutschen die Knöpfe unter den
          Titel und er bekommt die volle Kartenbreite (gemessen 228 px). */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex items-center gap-3 min-w-0">
          <span
            className="flex h-9 w-9 flex-none items-center justify-center rounded-lg"
            style={{ background: meta.bg, color: meta.color }}
          >
            <Icon className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-medium text-foreground truncate">{document.title}</p>
            <p className="text-xs text-foreground-muted">{meta.label}</p>
          </div>
        </div>
        {kind === 'pdf' && !panelMounted ? (
          <PdfOpenButton document={document} label={meta.label} />
        ) : kind === 'explainable' && !panelMounted ? (
          // Its own page (`/erklaert/<slug>`); without a docked panel it opens
          // like the docs fallback below does.
          <a
            href={document.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-full bg-primary-600 text-white hover:bg-primary-600/90 transition-colors flex-shrink-0"
          >
            {meta.label} öffnen
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        ) : (
          <div className="flex items-center gap-1 flex-shrink-0">
            {panelMounted ? (
              <>
                <button
                  type="button"
                  onClick={() =>
                    useArtifactLiveStore.getState().setActiveArtifact({
                      id: `document-${document.documentId}`,
                      type: 'document',
                      documentId: document.documentId,
                      subtype: document.subtype,
                      title: document.title,
                      url: document.url,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-full bg-primary-600 text-white hover:bg-primary-600/90 transition-colors"
                >
                  {meta.label} öffnen
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
                {kind === 'pdf' ? (
                  <button
                    type="button"
                    onClick={() =>
                      void openPdfInNewTab(document.url).then(
                        (ok) => !ok && notifyError('PDF nicht mehr verfügbar')
                      )
                    }
                    className="rounded-full p-1.5 text-foreground-muted hover:bg-primary/10 hover:text-foreground"
                    aria-label={`${meta.label} in neuem Tab öffnen`}
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </button>
                ) : (
                  <a
                    href={document.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-full p-1.5 text-foreground-muted hover:bg-primary/10 hover:text-foreground"
                    aria-label={`${meta.label} in neuem Tab öffnen`}
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </>
            ) : (
              <a
                href={document.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-full bg-primary-600 text-white hover:bg-primary-600/90 transition-colors"
              >
                {meta.label} öffnen
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
        )}
      </div>
    </div>
  );
});
