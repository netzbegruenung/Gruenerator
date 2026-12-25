import { useDraft, useDraftActions } from '../draft/SiteDraftContext';
import { blockLabels } from '../editor/sidebar/blockLabels';

/**
 * A block the page does not show, on the canvas. Hidden by hand: a mark over its greyed content
 * with „Einblenden“. `empty` (no live article yet): one row in place of the content that says
 * when it appears. Styled by the frame's own CSS (`[data-hidden-row]` in SitePreviewFrame).
 */
export function HiddenBlockRow({
  blockId,
  titleId,
  reason,
}: {
  blockId: string;
  titleId: string;
  reason: 'hidden' | 'empty';
}) {
  const label = useDraft((d) => {
    const page = d.pages.find((entry) => entry.blocks.some((block) => block.id === blockId));
    return page ? (blockLabels(page.blocks).get(blockId) ?? 'Baustein') : 'Baustein';
  });
  const { setBlockHidden } = useDraftActions();
  return (
    <div data-hidden-row="">
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        width="20"
        height="20"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
        <line x1="1" y1="1" x2="23" y2="23" />
      </svg>
      {/* Hidden by hand, the block's own heading keeps the title id. */}
      <span id={reason === 'empty' ? titleId : undefined}>
        {reason === 'hidden'
          ? `${label} ist ausgeblendet`
          : `${label} erscheint, sobald ein Artikel live ist`}
      </span>
      {reason === 'hidden' && (
        <button
          type="button"
          onClick={(event) => {
            // Showing it again is the whole click; it does not also select the block.
            event.stopPropagation();
            setBlockHidden(blockId, false);
          }}
        >
          Einblenden
        </button>
      )}
    </div>
  );
}
