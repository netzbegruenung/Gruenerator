'use client';

import { ArrowRight } from 'lucide-react';
import { createElement, useContext } from 'react';

import { CreatedSitePreviewContext } from '../../context/SiteFormPreviewContext';
import { ToolCallUI } from '../ToolCallUI';

/** What `site_anlegen` and `site_form_anlegen` answer once a page exists. */
function createdSite(result: unknown) {
  if (!result || typeof result !== 'object') return null;
  const { titel, adresse, editor_link } = result as Record<string, unknown>;
  if (typeof adresse !== 'string' || typeof editor_link !== 'string') return null;
  // A path of this app only; a stored result is never rendered as a foreign link.
  if (!editor_link.startsWith('/sites/')) return null;
  return { titel: typeof titel === 'string' ? titel : adresse, adresse, editor_link };
}

/**
 * `site_anlegen` / `site_form_anlegen`: the usual result line, the new page and the way to its
 * editor.
 */
export function SiteCreateToolUI({
  toolName,
  args,
  result,
}: {
  toolName: string;
  args: Record<string, unknown>;
  result: unknown;
}) {
  const Preview = useContext(CreatedSitePreviewContext);
  const created = createdSite(result);
  return (
    <>
      <ToolCallUI
        toolName={toolName}
        args={args}
        state={result ? 'result' : 'call'}
        result={result}
      />
      {created && (
        <div className="my-2 flex flex-col items-start gap-2 rounded-xl border border-primary/20 bg-primary/5 px-4 py-3">
          <p className="m-0 text-sm font-medium text-foreground [overflow-wrap:anywhere]">
            {created.titel}
          </p>
          {Preview && createElement(Preview, { handle: created.adresse })}
          <a
            href={created.editor_link}
            className="inline-flex min-h-11 items-center gap-1.5 text-sm text-primary transition-colors hover:text-primary/80"
          >
            Im Editor öffnen
            <ArrowRight className="size-3.5" aria-hidden />
          </a>
        </div>
      )}
    </>
  );
}
