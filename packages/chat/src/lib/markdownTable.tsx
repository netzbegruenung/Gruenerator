import { type ReactNode } from 'react';

/**
 * Tabellen aus Chat-Antworten. Eine breite Tabelle scrollt waagerecht; damit
 * man sie auch ohne Maus scrollen kann, ist der Rahmen ein benannter,
 * fokussierbarer Bereich (WCAG 2.1.1, axe `scrollable-region-focusable`).
 * Kopfzellen sagen mit `scope="col"`, dass sie ihre Spalte beschriften — ein
 * Markdown-Tabellenkopf ist immer genau eine Zeile (#6269).
 *
 * Geteilt von beiden Darstellungswegen (`citationMarkdownComponents`,
 * `streamdownComponents`), damit sie nicht auseinanderlaufen.
 */
export function MarkdownTable({ children }: { children?: ReactNode }) {
  return (
    <div
      role="region"
      aria-label="Tabelle"
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- scrollbarer Bereich, siehe oben
      tabIndex={0}
      className="my-4 overflow-x-auto rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    >
      <table className="w-full min-w-[28rem] border-collapse">{children}</table>
    </div>
  );
}

export function MarkdownTableHeaderCell({ children }: { children?: ReactNode }) {
  return (
    <th scope="col" className="border border-border px-3 py-2 text-left font-semibold">
      {children}
    </th>
  );
}
