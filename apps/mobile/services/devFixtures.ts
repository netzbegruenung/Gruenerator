import { type ShareListItem } from '@gruenerator/contracts';

import { DEV_AUTH_BYPASS } from './devAuth';

/**
 * Sample content for the DEV auth bypass.
 *
 * The bypass authenticates a synthetic user client-side without a backend, so every
 * list endpoint answers 401 and the screens that live off those lists render an
 * error or an empty plate — which makes them useless for exactly the layout work
 * the bypass exists for.
 *
 * So under the bypass — and only there, `DEV_AUTH_BYPASS` already carries the
 * `__DEV__` backstop — the list services short-circuit to the fixtures below
 * instead of calling the API. Writes are not faked: creating or deleting still
 * hits the backend and still fails.
 */
export const DEV_FIXTURES_ENABLED = DEV_AUTH_BYPASS;

/** Timestamps relative to app start, so the tiles show plausible "vor 2 Std" metadata. */
const HOUR = 60 * 60 * 1000;
const startedAt = Date.now();
const ago = (hours: number): string => new Date(startedAt - hours * HOUR).toISOString();

/**
 * Image shares as `/share/recent` returns them; the Profilbild library picks
 * its saved Profilbilder out of these.
 *
 * Typed as the contract row and filled the way Postgres answers: a nullable
 * `title`, and `fileSize` as the string `pg` returns for BIGINT. Fixtures that
 * quietly assume a friendlier shape are a large part of why the emulator stayed
 * green while real accounts crashed.
 */
export const DEV_SHARES: ShareListItem[] = [
  {
    id: 'dev-row-sonnenblumenfeld',
    shareToken: 'dev-image-sonnenblumenfeld',
    mediaType: 'image',
    title: 'Sonnenblumenfeld bei Sonnenaufgang',
    status: 'ready',
    createdAt: ago(5),
    imageType: 'pure-create',
    contentOrigin: 'ki',
    thumbnailPath: null,
    fileSize: '184320',
    duration: null,
    imageMetadata: {},
    downloadCount: 0,
  },
  {
    id: 'dev-row-lastenrad',
    shareToken: 'dev-image-lastenrad',
    mediaType: 'image',
    title: 'Lastenrad in der Innenstadt',
    status: 'ready',
    createdAt: ago(21),
    imageType: 'universal-edit',
    contentOrigin: 'ki',
    thumbnailPath: 'uploads/dev-lastenrad.webp',
    fileSize: '221184',
    duration: null,
    imageMetadata: {},
    downloadCount: 3,
  },
  {
    id: 'dev-row-windpark',
    shareToken: 'dev-image-windpark',
    mediaType: 'image',
    title: 'Windpark im Abendlicht',
    status: 'ready',
    createdAt: ago(70),
    imageType: 'dreizeilen',
    contentOrigin: 'sharepic',
    thumbnailPath: null,
    fileSize: '150528',
    duration: null,
    imageMetadata: {},
    downloadCount: 0,
  },
  {
    // Untitled on purpose: `title` is a nullable column, so the mapper's
    // "Ohne Titel" fallback should be exercised by the fixtures too.
    id: 'dev-row-portrait',
    shareToken: 'dev-image-portrait',
    mediaType: 'image',
    title: null,
    status: 'ready',
    createdAt: ago(94),
    imageType: 'profilbild',
    contentOrigin: 'sharepic',
    thumbnailPath: null,
    fileSize: '98304',
    duration: null,
    imageMetadata: {},
    downloadCount: 1,
  },
];
