import type { ReactNode } from 'react';
import Link from '@docusaurus/Link';
import styles from './styles.module.css';

/**
 * A row of choices ("Welcher Einstieg passt zu mir?"). Write the title as the
 * card's first bold line, not as a prop: the chat's docs index strips JSX tags
 * but keeps their text (scripts/generate-docs-index.mjs), so a title prop would
 * vanish from the search corpus.
 *
 *   <Cards>
 *     <Card href="#mit-einer-vorlage-beginnen">
 *       **Vorlage verwenden** Du suchst zuerst einen Look …
 *     </Card>
 *   </Cards>
 */
export function Cards({ children }: { children: ReactNode }): ReactNode {
  return <div className={styles.cards}>{children}</div>;
}

export function Card({ href, children }: { href: string; children: ReactNode }): ReactNode {
  return (
    <Link to={href} className={styles.card}>
      {children}
    </Link>
  );
}
