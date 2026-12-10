import type { ReactNode } from 'react';
import Link from '@docusaurus/Link';
import Heading from '@theme/Heading';
import { useDocById, useDocsSidebar } from '@docusaurus/plugin-content-docs/client';
import type {
  PropSidebarItem,
  PropSidebarItemCategory,
  PropSidebarItemLink,
} from '@docusaurus/plugin-content-docs';

import styles from './styles.module.css';

/**
 * The overview of a sidebar area (Guides, Features), built from the sidebar it sits in: one card per
 * category, then one list per category. Reading the sidebar instead of
 * listing guides by hand means a new guide appears here the moment it lands in
 * its folder — a hand-written list drifts, and `onBrokenLinks` would only
 * catch a removed page, never a missing one.
 *
 * A guide that needs no prior knowledge says so with
 * `sidebar_custom_props: { einstieg: true }` in its own frontmatter.
 */

const isCategory = (item: PropSidebarItem): item is PropSidebarItemCategory =>
  item.type === 'category';

const isDocLink = (item: PropSidebarItem): item is PropSidebarItemLink =>
  item.type === 'link' && typeof item.docId === 'string';

/** In-page anchor for a category, e.g. „Bilder & Videos" → `bilder-videos`. */
const anchorFor = (label: string): string =>
  label
    .toLowerCase()
    .replace(/&/g, '')
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9äöüß-]/g, '');

function Einstieg(): ReactNode {
  return <span className={styles.einstieg}>Einstieg</span>;
}

function GuideEntry({ item }: { item: PropSidebarItemLink }): ReactNode {
  const doc = useDocById(item.docId);
  return (
    <li>
      <Link to={item.href} className={styles.guideLink}>
        {item.label}
      </Link>
      {item.customProps?.einstieg === true && <Einstieg />}
      {doc?.description && <span className={styles.guideDescription}> {doc.description}</span>}
    </li>
  );
}

/** Singular and plural noun for the per-category count on each card. */
type Unit = readonly [one: string, many: string];

export default function GuideOverview({ unit = ['Guide', 'Guides'] }: { unit?: Unit }): ReactNode {
  const sidebar = useDocsSidebar();
  const categories = (sidebar?.items ?? []).filter(isCategory);

  return (
    <>
      <ul className={styles.cards}>
        {categories.map((category) => {
          const count = category.items.filter(isDocLink).length;
          return (
            <li key={category.label}>
              <Link to={`#${anchorFor(category.label)}`} className={styles.card}>
                <h3 className={styles.cardTitle}>🗃️ {category.label}</h3>
                {category.description && <p className={styles.cardText}>{category.description}</p>}
                <span className={styles.cardCount}>
                  {count === 1 ? `1 ${unit[0]}` : `${count} ${unit[1]}`}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>

      {categories.map((category) => (
        <section key={category.label}>
          <Heading as="h2" id={anchorFor(category.label)} className={styles.sectionTitle}>
            {category.label}
          </Heading>
          <ul className={styles.guides}>
            {category.items.filter(isDocLink).map((item) => (
              <GuideEntry key={item.docId} item={item} />
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
