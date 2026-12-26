import { useRef, useState, type ReactNode, type RefObject } from 'react';
import { useDoc } from '@docusaurus/plugin-content-docs/client';
import Content from '@theme-original/DocItem/Content';
import type ContentType from '@theme/DocItem/Content';
import type { WrapperProps } from '@docusaurus/types';
import styles from './styles.module.css';

type Props = WrapperProps<typeof ContentType>;

/**
 * "Seite kopieren": puts the page's text plus its address on the clipboard,
 * for pasting into a chat or a mail. It copies the rendered text, not the
 * MDX source — the source carries imports and component tags a reader can't
 * use, and the site doesn't ship it.
 */
function CopyPageButton({ target }: { target: RefObject<HTMLDivElement | null> }): ReactNode {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    const article = target.current?.querySelector<HTMLElement>('.theme-doc-markdown');
    if (!article) return;
    try {
      await navigator.clipboard.writeText(
        `${article.innerText.trim()}\n\nQuelle: ${window.location.href}`
      );
    } catch {
      return; // clipboard refused (insecure context, denied permission): nothing to confirm
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const label = copied ? 'Kopiert' : 'Seite kopieren';
  return (
    <button
      type="button"
      className={styles.copy}
      onClick={() => void copy()}
      title={label}
      aria-label={label}
    >
      {copied ? (
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <path d="M20 6 9 17l-5-5" />
        </svg>
      ) : (
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <rect x="9" y="9" width="12" height="12" rx="2" />
          <path d="M5 15V5a2 2 0 0 1 2-2h10" />
        </svg>
      )}
      <span className={styles.status} aria-live="polite">
        {copied ? 'Seite kopiert' : ''}
      </span>
    </button>
  );
}

export default function ContentWrapper(props: Props): ReactNode {
  const ref = useRef<HTMLDivElement>(null);
  const { uebersicht } = useDoc().frontMatter as { uebersicht?: boolean };
  // The overview uses the full width and has no text worth copying.
  if (uebersicht) return <Content {...props} />;
  return (
    <div ref={ref} className={styles.wrapper}>
      <CopyPageButton target={ref} />
      <Content {...props} />
    </div>
  );
}
