import { Download, Loader2, Mail } from 'lucide-react';

import { useSharepicArtifact } from '../../hooks/useSharepicArtifact';
import { cn } from '../../lib/utils';
import { useConfirmedAltText } from '../../stores/sharepicAltStore';
import { altTextKey } from '../artifact-panel/persistAltText';

import { SharepicBloom } from './SharepicBloom';

import type { SharepicVariant } from '../../hooks/useChatGraphStream';

interface SharepicVariantCardProps {
  variant: SharepicVariant;
  /** Message id: the placeholder continues the bloom the tool call began. */
  bloomAnchor?: string | null;
}

/**
 * The controls sit on the picture's lower edge — where a sharepic usually
 * carries its last line. So they show on hover and keyboard focus only, and
 * always where there is no hover (touch).
 */
const OVERLAY_REVEAL =
  'opacity-0 transition-[opacity,background-color] group-hover/sharepic:opacity-100 group-focus-within/sharepic:opacity-100 [@media(hover:none)]:opacity-100';

/** Dark glass — legible on any motif. */
const OVERLAY_BUTTON =
  'absolute bottom-3 z-10 flex min-h-10 items-center rounded-full bg-[rgba(30,36,32,0.72)] text-white backdrop-blur-sm hover:bg-[rgba(30,36,32,0.88)] focus:outline-none focus-visible:ring-2 focus-visible:ring-white';

/**
 * The sharepic as the chat shows it: the picture and nothing but „Bearbeiten",
 * a mail icon („Per Mail an mich senden") and a download icon on it. Everything else — versions, text, background,
 * the studio — lives in the side panel that „Bearbeiten" (or a click on the
 * picture) opens.
 */
export function SharepicVariantCard({ variant, bloomAnchor = null }: SharepicVariantCardProps) {
  const {
    imageBase64,
    isRendering,
    renderError,
    isActiveForChat,
    label,
    activate,
    download,
    headVersion,
    canMail,
    isMailing,
    sendByMail,
  } = useSharepicArtifact(variant);
  const confirmedAlt = useConfirmedAltText(
    variant.id,
    variant.confirmedAlts,
    altTextKey(headVersion ?? 0, 0)
  );

  if (renderError) {
    return (
      <div className="rounded-lg border border-border p-4 text-sm text-foreground-muted">
        Sharepic-Vorschau konnte nicht gerendert werden.
        <button onClick={activate} className="ml-2 text-primary hover:underline">
          Bearbeiten
        </button>
      </div>
    );
  }

  if (!imageBase64) {
    return (
      <SharepicBloom
        anchor={bloomAnchor}
        className="aspect-[4/5] w-[min(100%,300px)] rounded-2xl"
      />
    );
  }

  return (
    <div
      className={cn(
        'group/sharepic relative w-fit max-w-[min(100%,340px)] overflow-hidden rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.08),0_8px_24px_rgba(0,0,0,0.08)]',
        isActiveForChat && 'outline-2 outline-offset-3 outline-primary'
      )}
    >
      <button
        type="button"
        onClick={activate}
        className="block cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-inset"
        aria-label={`${label} öffnen`}
      >
        <img
          src={imageBase64}
          alt={confirmedAlt ?? variant.altText ?? `${label}-Sharepic`}
          className={cn(
            'block max-h-[440px] w-auto max-w-full transition-opacity',
            isRendering ? 'opacity-60' : 'opacity-100'
          )}
        />
      </button>
      <div
        className={cn(
          'pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-b from-transparent to-black/45',
          OVERLAY_REVEAL
        )}
        aria-hidden
      />
      <button
        type="button"
        onClick={activate}
        className={cn(OVERLAY_BUTTON, OVERLAY_REVEAL, 'left-3 px-4 text-sm font-semibold')}
      >
        Bearbeiten
      </button>
      {canMail && (
        <button
          type="button"
          onClick={() => void sendByMail()}
          disabled={isMailing}
          aria-busy={isMailing}
          className={cn(OVERLAY_BUTTON, OVERLAY_REVEAL, 'right-15 w-10 justify-center')}
          aria-label={isMailing ? 'Sharepic wird gesendet' : 'Per Mail an mich senden'}
          title="Per Mail an mich senden"
        >
          {isMailing ? (
            <Loader2 className="h-[18px] w-[18px] animate-spin" aria-hidden />
          ) : (
            <Mail className="h-[18px] w-[18px]" aria-hidden />
          )}
        </button>
      )}
      <button
        type="button"
        onClick={() => void download()}
        className={cn(OVERLAY_BUTTON, OVERLAY_REVEAL, 'right-3 w-10 justify-center')}
        aria-label="Sharepic herunterladen"
      >
        <Download className="h-[18px] w-[18px]" aria-hidden />
      </button>
    </div>
  );
}
