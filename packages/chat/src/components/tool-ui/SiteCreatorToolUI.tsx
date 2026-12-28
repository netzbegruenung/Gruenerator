'use client';

import {
  SITE_CREATED_EVENT,
  SITE_SKETCH_EVENT,
  type SiteCreatedEventDetail,
  type SiteSketchEventDetail,
} from '@gruenerator/contracts';
import { ArrowRight } from 'lucide-react';
import { createElement, useContext, useEffect, useRef } from 'react';

import { CreatedSitePreviewContext } from '../../context/SiteFormPreviewContext';
import { ToolCallUI } from '../ToolCallUI';

/**
 * Site creator (/sites/erstellen): the two tools speak to the phone beside the chat through
 * window events, the same way `site_bearbeiten` reaches the open editor.
 */

/** `site_skizze`: draws nothing in the chat; hands what it learned to the phone. */
export function SiteSketchToolUI({ args }: { args: Record<string, unknown> }) {
  const key = JSON.stringify(args);
  useEffect(() => {
    const detail = JSON.parse(key) as SiteSketchEventDetail;
    window.dispatchEvent(new CustomEvent(SITE_SKETCH_EVENT, { detail }));
  }, [key]);
  return null;
}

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
 * editor. The creator beside the chat also shows a new Website.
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
  // An old message drawn again already has its result; only a live one moves the creator.
  const hadResultAtMount = useRef(result !== undefined);
  const adresse = toolName === 'site_anlegen' ? (created?.adresse ?? null) : null;
  useEffect(() => {
    if (hadResultAtMount.current || !adresse) return;
    const detail: SiteCreatedEventDetail = { adresse };
    window.dispatchEvent(new CustomEvent(SITE_CREATED_EVENT, { detail }));
  }, [adresse]);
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
