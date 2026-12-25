import type { ReactNode } from 'react';
import Heading from '@theme/Heading';
import DocCardList from '@theme/DocCardList';
import { useDocsSidebar } from '@docusaurus/plugin-content-docs/client';
import type { PropSidebarItem, PropSidebarItemCategory } from '@docusaurus/plugin-content-docs';

import styles from './styles.module.css';

/**
 * The Guides overview, built from its sidebar: one section per category,
 * its guides as the same cards Docusaurus draws on the category pages
 * (`DocCardList`). Reading the sidebar instead of listing guides by hand means
 * a new guide appears here the moment it lands in its folder — a hand-written
 * list drifts, and `onBrokenLinks` would only catch a removed page, never a
 * missing one.
 */

const isCategory = (item: PropSidebarItem): item is PropSidebarItemCategory =>
  item.type === 'category';

/** In-page anchor for a category, e.g. „Bilder & Videos" → `bilder-videos`. */
const anchorFor = (label: string): string =>
  label
    .toLowerCase()
    .replace(/&/g, '')
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9äöüß-]/g, '');

export default function GuideOverview(): ReactNode {
  const sidebar = useDocsSidebar();
  const categories = (sidebar?.items ?? []).filter(isCategory);

  return (
    <>
      {categories.map((category) => (
        <section key={category.label} className={styles.section}>
          <Heading as="h2" id={anchorFor(category.label)}>
            {category.label}
          </Heading>
          {category.description && <p>{category.description}</p>}
          <DocCardList items={category.items} />
        </section>
      ))}
    </>
  );
}
