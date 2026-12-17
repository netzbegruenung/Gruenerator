import { isPhotoHeroLayout, siteClaimSizeSchema, type SiteClaimSize } from '@gruenerator/contracts';
import { getHeroClaim2Fragment, getHeroClaimFragment } from '@gruenerator/contracts/site-ydoc';
import { Skeleton } from '@gruenerator/ui';
import { lazy, Suspense, useMemo } from 'react';

import { useDraftActions, useDraftBlock, useSiteYdoc } from '../../../draft/SiteDraftContext';
import { Choice } from '../../../editor/canvas/BlockLayoutField';
import { useFieldRegistry } from '../../../hooks/useFieldRegistry';
import { Field, SectionHeading } from '../common/Field';

// Tiptap loads in its own chunk, only when the claim field shows.
const ClaimEditor = lazy(() => import('../common/ClaimEditor'));

const AUTO = 'auto';
const SIZE_OPTIONS = [
  { value: AUTO, label: 'Automatisch' },
  { value: 'klein', label: 'Klein' },
  { value: 'mittel', label: 'Mittel' },
  { value: 'gross', label: 'Groß' },
] as const satisfies readonly { value: SiteClaimSize | typeof AUTO; label: string }[];

/** One claim line: its text and, on the full photo, its size. */
function ClaimLineField({
  blockId,
  leaf,
  label,
  sizeKey,
  showSize,
}: {
  blockId: string;
  leaf: 'claim' | 'claim2';
  label: string;
  sizeKey: 'claimSize' | 'claim2Size';
  showSize: boolean;
}) {
  const { handleFieldFocus, handleFieldBlur } = useFieldRegistry();
  const { setBlockField } = useDraftActions();
  const hero = useDraftBlock(blockId, 'hero');
  const ydoc = useSiteYdoc();
  const fragment = useMemo(
    () => (leaf === 'claim' ? getHeroClaimFragment : getHeroClaim2Fragment)(ydoc, blockId),
    [ydoc, blockId, leaf]
  );
  const path = `blocks.${blockId}.${leaf}`;
  return (
    <Field panel={blockId} path={path} htmlFor={`${blockId}-${leaf}`} label={label}>
      <Suspense fallback={<Skeleton className="h-24 rounded-md" />}>
        <ClaimEditor
          id={`${blockId}-${leaf}`}
          fragment={fragment}
          onFocus={() => handleFieldFocus(blockId, path)}
          onBlur={handleFieldBlur}
        />
      </Suspense>
      {showSize && (
        <Choice
          id={`${blockId}-${sizeKey}`}
          label="Größe"
          value={hero?.[sizeKey] ?? AUTO}
          options={SIZE_OPTIONS}
          onChange={(next) => {
            const size = siteClaimSizeSchema.safeParse(next);
            setBlockField(blockId, 'hero', { [sizeKey]: size.success ? size.data : null });
          }}
        />
      )}
    </Field>
  );
}

export function HeroSectionEditor({ blockId }: { blockId: string }) {
  const hero = useDraftBlock(blockId, 'hero');
  return (
    <div>
      <SectionHeading>Kopfbereich</SectionHeading>
      <p className="mb-md text-sm text-grey-600 dark:text-grey-400">
        Alle Texte im Kopfbereich änderst du direkt auf der Seite, das Bild per Klick darauf. Das
        Aussehen wählst du oben in der Werkzeugleiste. Social Media trägst du im Kontakt-Baustein
        ein.
      </p>

      {isPhotoHeroLayout(hero?.layout) && (
        <>
          <ClaimLineField
            blockId={blockId}
            leaf="claim"
            label="Spruch"
            sizeKey="claimSize"
            showSize={hero?.layout === 'vollbild'}
          />
          <ClaimLineField
            blockId={blockId}
            leaf="claim2"
            label="Zeile 2 (optional)"
            sizeKey="claim2Size"
            showSize={hero?.layout === 'vollbild'}
          />
        </>
      )}
    </div>
  );
}
