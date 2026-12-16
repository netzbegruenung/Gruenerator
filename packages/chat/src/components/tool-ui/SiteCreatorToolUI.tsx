'use client';

import {
  SITE_CREATED_EVENT,
  SITE_SKETCH_EVENT,
  type SiteCreatedEventDetail,
  type SiteSketchEventDetail,
} from '@gruenerator/contracts';
import { useEffect, useRef } from 'react';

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

/** `site_anlegen`: the usual result line, and the creator shows the new Website. */
export function SiteCreateToolUI({
  toolName,
  args,
  result,
}: {
  toolName: string;
  args: Record<string, unknown>;
  result: unknown;
}) {
  // An old message drawn again already has its result; only a live one moves the creator.
  const hadResultAtMount = useRef(result !== undefined);
  const adresse =
    result &&
    typeof result === 'object' &&
    'adresse' in result &&
    typeof result.adresse === 'string'
      ? result.adresse
      : null;
  useEffect(() => {
    if (hadResultAtMount.current || !adresse) return;
    const detail: SiteCreatedEventDetail = { adresse };
    window.dispatchEvent(new CustomEvent(SITE_CREATED_EVENT, { detail }));
  }, [adresse]);
  return (
    <ToolCallUI
      toolName={toolName}
      args={args}
      state={result ? 'result' : 'call'}
      result={result}
    />
  );
}
