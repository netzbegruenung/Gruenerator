import type { ReactNode } from 'react';
import styles from './styles.module.css';

/**
 * Wraps an ordered markdown list whose items open with a bold step name
 * ("1. **Vorlagen öffnen.** Öffne …") and sets the name on its own line.
 * The list stays plain markdown, so the docs index reads it unchanged.
 */
export default function Steps({ children }: { children: ReactNode }): ReactNode {
  return <div className={styles.steps}>{children}</div>;
}
