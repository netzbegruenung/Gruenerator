import { type ComponentProps } from 'react';

import styles from './styles.module.css';

/**
 * Wide tables scroll sideways on narrow screens. A scrolling area must be
 * reachable by keyboard (WCAG 2.1.1, axe `scrollable-region-focusable`), so
 * the wrapper is a focusable, named region and does the scrolling itself.
 */
export default function TableScroll(props: ComponentProps<'table'>) {
  return (
    <div className={styles.scroll} role="region" aria-label="Tabelle" tabIndex={0}>
      <table {...props} />
    </div>
  );
}
