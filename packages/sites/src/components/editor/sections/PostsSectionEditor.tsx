import { siteBlocksOf } from '@gruenerator/contracts';
import { Label } from '@gruenerator/ui';
import { useId } from 'react';

import { useSiteTerms } from '../../../blog/blogApi';
import { useDraft, useDraftActions } from '../../../draft/SiteDraftContext';
import { Choice } from '../../../editor/canvas/BlockLayoutField';
import { useSite } from '../../../hooks/useSite';
import { SectionHeading } from '../common/Field';

/**
 * „Neueste Artikel“: how many articles and from which category. The articles themselves come
 * from the blog; the title is edited on the page.
 */
export function PostsSectionEditor({ blockId }: { blockId: string }) {
  const block = useDraft((d) => {
    const found = siteBlocksOf(d.pages).find((entry) => entry.id === blockId);
    return found?.type === 'posts' ? found : null;
  });
  const { setBlockField } = useDraftActions();
  const { site } = useSite();
  const { data: terms = [] } = useSiteTerms(site.id);
  const categoryId = useId();
  if (!block) return null;
  const categories = terms.filter((term) => term.kind === 'category');
  return (
    <div>
      <SectionHeading>Neueste Artikel</SectionHeading>
      <Choice
        id={`${blockId}-count`}
        label="Anzahl"
        value={String(block.count ?? 3)}
        options={[
          { value: '3', label: '3 Artikel' },
          { value: '6', label: '6 Artikel' },
        ]}
        onChange={(next) => setBlockField(blockId, 'posts', { count: next === '6' ? 6 : 3 })}
      />
      <div className="mt-md">
        <Label htmlFor={categoryId} className="mb-1.5 block text-sm font-medium text-foreground">
          Kategorie
        </Label>
        <select
          id={categoryId}
          value={block.category ?? ''}
          onChange={(event) =>
            setBlockField(blockId, 'posts', { category: event.target.value || null })
          }
          className="h-9 w-full rounded-md border border-grey-300 bg-background-pure px-2 text-sm dark:border-grey-700"
        >
          <option value="">Alle Kategorien</option>
          {categories.map((term) => (
            <option key={term.id} value={term.slug}>
              {term.name}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
