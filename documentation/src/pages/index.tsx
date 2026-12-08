import type { ReactNode } from 'react';
import Link from '@docusaurus/Link';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import Layout from '@theme/Layout';
import SearchBar from '@theme/SearchBar';
import { SECTIONS, QUICK_TASKS, EXTRA_LINKS, SEARCH_SHORTCUTS } from '@site/src/nav/sections';
import styles from './index.module.css';

/**
 * Start page (12/2026), help-centre pattern: search first, then the common
 * tasks, then every section with its top pages. The search here is the same
 * plugin component as in the navbar, enlarged; the sharepics are decoration.
 */
const PICS = [
  '/img/features/sharepic-goodnews.webp',
  '/img/features/sharepic-infografik-zahl.webp',
  '/img/features/sharepic-aufruf.webp',
];

export default function Home(): ReactNode {
  const { siteConfig } = useDocusaurusContext();

  return (
    <Layout
      title={`${siteConfig.title}`}
      description="Dokumentation für den Grünerator - die grüne KI für Bündnis 90/Die Grünen"
    >
      <header className={styles.band}>
        <div className={`${styles.wrap} ${styles.stage}`}>
          <div>
            <h1 className={styles.title}>So geht Grünerator.</h1>
            <p className={styles.lead}>
              Anleitungen für alles, was du mit der grünen KI machst: Texte, Sharepics,
              Präsentationen, Notebooks und eure Landesverbands-Rezepte.
            </p>
            <div className={styles.searchArea}>
              <div className={styles.search}>
                <SearchBar />
              </div>
              <nav aria-label="Häufig gesucht" className={styles.chips}>
                {SEARCH_SHORTCUTS.map((c) => (
                  <Link key={c.to} to={c.to} className={styles.chip}>
                    {c.label}
                  </Link>
                ))}
              </nav>
              <div>
                <Link to="https://gruenerator.eu/chat" className={styles.ask}>
                  <svg
                    viewBox="0 0 24 24"
                    width="18"
                    height="18"
                    aria-hidden="true"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z" />
                    <path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" />
                  </svg>
                  Den Grünerator fragen
                </Link>
              </div>
            </div>
          </div>
          <div className={styles.stack} aria-hidden="true">
            {PICS.map((src, i) => (
              <img key={src} src={src} alt="" className={styles[`pic${i}`]} />
            ))}
          </div>
        </div>
      </header>

      <main className={styles.main}>
        <section className={styles.block} aria-labelledby="aufgaben">
          <h2 id="aufgaben" className={styles.h2}>
            Was willst du heute machen?
          </h2>
          <ul className={styles.tasks}>
            {QUICK_TASKS.map((t) => (
              <li key={t.to}>
                <Link to={t.to} className={styles.task}>
                  <span className={styles.taskLabel}>{t.label}</span>
                  <span className={styles.taskDesc}>{t.description}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section className={styles.block} aria-labelledby="doku">
          <h2 id="doku" className={styles.h2}>
            Die ganze Doku
          </h2>
          <div className={styles.directory}>
            {SECTIONS.map((s) => (
              <section key={s.id} aria-labelledby={`dir-${s.id}`}>
                <h3 id={`dir-${s.id}`} className={styles.dirTitle}>
                  <Link to={s.intro}>{s.label}</Link>
                </h3>
                <ul className={styles.dirLinks}>
                  {(s.topPages ?? []).map((l) => (
                    <li key={l.to}>
                      <Link to={l.to}>{l.label}</Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
          <p className={styles.extra}>
            Außerdem{' '}
            {Object.values(EXTRA_LINKS).map((l, i, all) => (
              <span key={l.to}>
                <Link to={l.to}>{l.label}</Link>
                {i < all.length - 2 ? ', ' : i === all.length - 2 ? ' und ' : '.'}
              </span>
            ))}
          </p>
        </section>
      </main>
    </Layout>
  );
}
