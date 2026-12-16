import { type GrueneratorAdapterCallbacks } from '@gruenerator/chat';
import { type SiteCreatedEventDetail, type SiteSketchEventDetail } from '@gruenerator/contracts';
import { createContext, useContext } from 'react';

/**
 * What the creator's chat cards hand to the phone preview: `site_skizze` the sketch so far,
 * `site_anlegen` the new Website. The app's stand-in for the window events the web creator
 * fires; outside the creator there is no context and the cards stay silent.
 */
export interface SiteCreatorContextValue {
  /** `toolCallId` lets the creator take each call once, however often its card mounts. */
  onSketch(toolCallId: string, detail: SiteSketchEventDetail): void;
  onCreated(detail: SiteCreatedEventDetail): void;
}

export const SiteCreatorContext = createContext<SiteCreatorContextValue | null>(null);

export function useSiteCreator(): SiteCreatorContextValue | null {
  return useContext(SiteCreatorContext);
}

/**
 * The creator talks on its own thread, created before the first turn: nothing here may move the
 * main chat's thread or message count in the global agent store, so it passes no callbacks.
 */
export const SITE_CREATOR_CALLBACKS: GrueneratorAdapterCallbacks = {};
