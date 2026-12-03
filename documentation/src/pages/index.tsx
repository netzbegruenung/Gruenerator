import type { ReactNode } from 'react';
import Link from '@docusaurus/Link';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import Layout from '@theme/Layout';
import { SECTIONS, QUICK_TASKS, EXTRA_LINKS } from '@site/src/nav/sections';
import styles from './index.module.css';

/**
 * Quiet start page (12/2026): one title, the common tasks, the areas — each
 * as a plain list. Search and "Zum Grünerator" live in the navbar, so the page
 * doesn't repeat them; the areas' top pages live in their sidebars and the
 * footer, so the cards don't either.
 */
function LinkList({
  items,
}: {
  items: { label: string; description: string; to: string }[];
}): ReactNode {
  return (
    <ul className={styles.list}>
      {items.map((item) => (
        <li key={item.to}>
          <Link to={item.to} className={styles.item}>
            <span className={styles.itemLabel}>{item.label}</span>
            <span className={styles.itemDescription}>{item.description}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function Home(): ReactNode {
  const { siteConfig } = useDocusaurusContext();

  return (
    <Layout
      title={`${siteConfig.title}`}
      description="Dokumentation für den Grünerator - die grüne KI für Bündnis 90/Die Grünen"
    >
      <main className={styles.page}>
        <header className={styles.hero}>
          <h1 className={styles.title}>Grünerator Dokumentation</h1>
          <p className={styles.subtitle}>
            Alles, was du über die grüne KI wissen musst — von der ersten Frage bis zum eigenen
            Notebook.
          </p>
        </header>

        <section className={styles.section} aria-labelledby="loslegen">
          <h2 id="loslegen" className={styles.sectionTitle}>
            Direkt loslegen
          </h2>
          <LinkList items={QUICK_TASKS} />
        </section>

        <section className={styles.section} aria-labelledby="bereiche">
          <h2 id="bereiche" className={styles.sectionTitle}>
            Alle Bereiche
          </h2>
          <LinkList
            items={SECTIONS.map((s) => ({
              label: s.label,
              description: s.description,
              to: s.intro,
            }))}
          />
          <p className={styles.extra}>
            Außerdem:{' '}
            {Object.values(EXTRA_LINKS).map((link, i) => (
              <span key={link.to}>
                {i > 0 && ' · '}
                <Link to={link.to}>{link.label}</Link>
              </span>
            ))}
          </p>
        </section>
      </main>
    </Layout>
  );
}
