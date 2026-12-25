/**
 * Typed Route Definitions for Expo Router
 * Provides type-safe navigation helpers
 */

import type { Href } from 'expo-router';

/**
 * All valid app routes as a union type
 */
export type AppRoute =
  // The tabs: Start (the chat), Projekte, Workplace, Tools
  | '/'
  | '/start'
  | '/projekte'
  | '/studio'
  // Tools pinned to the bar in place of Projekte or the Workplace
  | '/tab-marktplatz'
  | '/tab-uebersetzer'
  | '/tab-parteitage'
  | '/tab-sites'
  | '/tools'
  // Tools
  | '/(focused)/reel'
  | '/(focused)/parteitage'
  | '/(focused)/terminumfragen'
  | '/(focused)/sites'
  | '/(focused)/sites/[id]'
  | '/(fullscreen)/video-editor'
  | '/(focused)/scanner' // redirects to Tools
  | '/(focused)/vorlagen'
  | '/(focused)/profilbild'
  | '/(focused)/sticker'
  | '/(focused)/sticker-neu'
  | '/(focused)/marktplatz'
  | '/(focused)/uebersetzer'
  // Briefing; `/(focused)/wissen` only redirects to Projekte
  | '/(focused)/wissen'
  | '/(focused)/briefing'
  | '/(focused)/umfragen'
  | '/(focused)/suche'
  // Auth routes
  | '/(auth)/login'
  | '/(auth)/onboarding'
  | '/auth/callback'
  // Focused routes
  | '/(focused)/chat-conversation'
  // Notebook routes — push with `{ withAnchor: true }` (see `app/notebook/[id]/_layout.tsx`)
  | '/notebook/[id]'
  | '/notebook/[id]/chat'
  | '/(focused)/notebook-reader'
  | '/(focused)/agents'
  // Fullscreen routes
  | '/(fullscreen)/subtitle-editor';

/**
 * Modal routes that accept parameters
 */
export interface ModalRouteParams {
  '/(focused)/briefing': {
    /** Opens one briefing card at start, e.g. `keywords`. An unknown value opens none. */
    karte?: string;
  };
  '/(focused)/vorlagen': {
    /** A group of sharepic forms (`zitat`) or any form inside one, as on web's `/vorlagen?form=`. */
    form?: string;
    /** `print`: the print Vorlagen. */
    cat?: string;
    /** With `cat=print`: one print product (`visitenkarte`, `plakat`, `flyer`). */
    druck?: string;
    /** Opens this Vorlage's preview once (a collection's Vorlagen). */
    vorlage?: string;
  };
  '/(focused)/umfragen': {
    /** A single parliament's page (`bayern`, `oesterreich` …). An unknown value leads back to the overview. */
    land?: string;
  };
  '/(focused)/chat-conversation': {
    threadId: string;
    initialMessage?: string;
    /** @deprecated Redirects to the notebook chat. */
    notebookId?: string;
    agentId?: string;
    initialComposerText?: string;
    /** `1` opens the chat in a voice call. */
    voice?: string;
    /** New chat filed in this Projekt; created together with its first turn. */
    groupId?: string;
    /** `1`: a team chat — every member of the Projekt may write in it. */
    teamShared?: string;
    /** Unique per start; guards against a remount replaying the hand-off. */
    handoff?: string;
  };
  '/notebook/[id]/chat': {
    /** Registry id of a system notebook, or the UUID of a user notebook. */
    id: string;
    /** An existing conversation; omitted for a new one. */
    threadId?: string;
    /** Sent as the first question of a new conversation. */
    initialMessage?: string;
    title?: string;
  };
  '/notebook/[id]': {
    /** Registry id of a system notebook, or the UUID of a user notebook. */
    id: string;
    title?: string;
  };
  '/(focused)/notebook-reader': {
    /** A system document: the hit's `*-system` collection and its URL. */
    collectionId?: string;
    sourceUrl?: string;
    /** A user's own document, read through `notebookId` when it is shared. */
    documentId?: string;
    notebookId?: string;
    /** The search the hit came from — its terms mark the passages. */
    query: string;
    /** Shown while the document loads. */
    title: string;
    /** '1' when opened from a chat's source link: no "into the chat" buttons
     *  over a chat that is already open. */
    fromChat?: string;
  };
  '/(fullscreen)/subtitle-editor': {
    projectId: string;
    /** Full project as JSON (reel tool's fast path); absent → fetched by id. */
    projectData?: string;
    /** '1' opens the share/export sheet immediately (ReelReadyScreen "Teilen"). */
    openShare?: string;
  };
}

/**
 * Type-safe route helper
 * Converts a string route to the Href type expected by Expo Router
 */
export function route(path: AppRoute): Href {
  return path as Href;
}

/**
 * Type-safe route with params helper
 * Creates a properly typed route object for navigation with parameters.
 *
 * Type Safety: The generic constraint ensures:
 * - `pathname` must be a valid key from ModalRouteParams
 * - `params` must match the corresponding parameter interface
 *
 * The double cast through `unknown` is required because expo-router's
 * Href type is a strict union that doesn't overlap with our generic object shape.
 * This is safe because we validate correctness at the function boundary.
 */
export function routeWithParams<T extends keyof ModalRouteParams>(
  pathname: T,
  params: ModalRouteParams[T]
): Href {
  return { pathname, params } as unknown as Href;
}

/**
 * Feature route configuration type
 */
export interface FeatureRouteConfig {
  id: string;
  label: string;
  icon: string;
  route: AppRoute;
}
