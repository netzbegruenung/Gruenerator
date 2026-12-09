import { printVorlageThumbPath, sharepicVorlageThumbPath } from '@gruenerator/contracts';
import { SectionHeader } from '@gruenerator/ui';
import { useQuery } from '@tanstack/react-query';
import { type JSX } from 'react';
import { Link } from 'react-router-dom';

import { type ToolThemeId } from '../../../config/toolRegistry';
import { getToolTheme } from '../../../config/toolTheme';
import { printVorlagenQuery, useSharepicVorlagen } from '../../vorlagen/hooks/useSharepicVorlagen';
import { PRINT_PRODUCTS } from '../../vorlagen/printProducts';
import { groupHasForm, VORLAGEN_GROUPS } from '../../vorlagen/vorlagenGroups';

import { cn } from '@/utils/cn';
import { resolveApiAssetUrl } from '@/utils/platform';

/** The pastel fields of the start page's tool tiles, taken in turn. */
const TINTS: readonly ToolThemeId[] = [
  'docs',
  'reels-untertitel',
  'sheets',
  'presentations',
  'canvas-ki',
  'boards',
  'voice',
  'vorlagen',
];

interface Category {
  key: string;
  label: string;
  href: string;
  thumb: string;
}

/**
 * „Vorlagen durchsuchen": one tile per kind of Vorlage this country's catalogue
 * holds, showing one of them, and opening the catalogue narrowed to that kind.
 */
export function VorlagenCategories(): JSX.Element | null {
  const sharepics = useSharepicVorlagen().data ?? [];
  const prints = useQuery(printVorlagenQuery()).data ?? [];

  const categories: Category[] = [
    ...VORLAGEN_GROUPS.flatMap((group) => {
      const first = sharepics.find((v) => groupHasForm(group, v.form));
      return first
        ? [
            {
              key: group.id,
              label: group.label,
              href: `/vorlagen?form=${group.id}`,
              thumb: sharepicVorlageThumbPath(first.id, 1, first.thumbVersion),
            },
          ]
        : [];
    }),
    ...PRINT_PRODUCTS.flatMap((product) => {
      const first = prints.find((v) => product.formats.test(v.spec.format));
      return first
        ? [
            {
              key: product.id,
              label: product.label,
              href: `/vorlagen?cat=print&druck=${product.id}`,
              thumb: printVorlageThumbPath(first.id, 1, first.thumbVersion),
            },
          ]
        : [];
    }),
  ];

  if (categories.length === 0) return null;

  return (
    <section aria-label="Vorlagen durchsuchen">
      <SectionHeader title="Vorlagen durchsuchen" />
      <ul className="m-0 grid list-none auto-cols-[minmax(15rem,1fr)] grid-flow-col grid-rows-2 gap-3 overflow-x-auto p-1">
        {categories.map((category, index) => {
          const theme = getToolTheme(TINTS[index % TINTS.length]);
          return (
            <li key={category.key}>
              <Link
                to={category.href}
                className={cn(
                  'group flex h-24 items-center justify-between gap-3 overflow-hidden rounded-2xl pl-5 no-underline',
                  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600',
                  theme?.tile
                )}
              >
                <span className={cn('text-base font-semibold', theme?.title)}>
                  {category.label}
                </span>
                <img
                  src={resolveApiAssetUrl(category.thumb)}
                  alt=""
                  loading="lazy"
                  className="mr-4 w-20 flex-none translate-y-3 rotate-3 self-start rounded-md shadow-md transition-transform group-hover:translate-y-1.5 motion-reduce:transition-none"
                />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
