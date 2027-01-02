import { SCHEDULE_POLL_COPY } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import {
  actionUrlIsOpenable,
  actionUrlLabel,
  actionUrlToRoute,
  documentIdFromUrl,
} from './actionUrl';

/**
 * Backend `action_url`s are web paths. Getting the document ones wrong sends a
 * notification tap to a route expo-router has no screen for, and the tap does
 * nothing — the regression behind `d9234a224 route mobile notification links`.
 */

describe('documentIdFromUrl', () => {
  it.each(['/document/abc123', '/docs/abc123', '/office/abc123'])(
    'extracts the id from %s',
    (url) => {
      expect(documentIdFromUrl(url)).toBe('abc123');
    }
  );

  it('stops at a query string or hash', () => {
    expect(documentIdFromUrl('/document/abc123?tab=chat')).toBe('abc123');
    expect(documentIdFromUrl('/document/abc123#heading')).toBe('abc123');
  });

  it('stops at a nested path segment', () => {
    expect(documentIdFromUrl('/office/abc123/versions')).toBe('abc123');
  });

  it('handles Notion-style slugs, which carry dashes', () => {
    expect(documentIdFromUrl('/document/kampagnenplan-berlin-a1b2c3')).toBe(
      'kampagnenplan-berlin-a1b2c3'
    );
  });

  it('returns null for non-document routes', () => {
    expect(documentIdFromUrl('/chat/thread-1')).toBeNull();
    expect(documentIdFromUrl('/gruppen/42')).toBeNull();
  });

  it('anchors at the start — a document path nested deeper is not a match', () => {
    expect(documentIdFromUrl('/share/document/abc123')).toBeNull();
  });

  it('returns null when the id is missing', () => {
    expect(documentIdFromUrl('/document/')).toBeNull();
    expect(documentIdFromUrl('/document')).toBeNull();
  });

  it('does not match a prefix that merely starts the same', () => {
    expect(documentIdFromUrl('/documents/abc123')).toBeNull();
  });
});

describe('actionUrlToRoute', () => {
  it('routes a document url to the fullscreen editor with the id as a param', () => {
    expect(actionUrlToRoute('/office/abc123?tab=chat')).toEqual({
      pathname: '/(fullscreen)/doc-editor',
      params: { id: 'abc123' },
    });
  });

  it('opens a chat thread in the chat', () => {
    expect(actionUrlToRoute('/chat/thread-1')).toEqual({
      pathname: '/(focused)/chat-conversation',
      params: { threadId: 'thread-1' },
    });
  });

  it.each(['/vorlagen', '/notebook/berlin-notebook', '/projekte/g1'])(
    'pushes %s unchanged — the app has a screen at that path',
    (url) => {
      expect(actionUrlToRoute(url)).toBe(url);
    }
  );

  it.each([
    '/boards/b1?card=c1',
    '/notebooks/n1/bearbeiten',
    '/agents/new',
    '/agentura/rezept/neu',
    '/agentura/rezept/presse/bearbeiten',
    '/projekte/rezept/neu',
    '/projekte/rezept/neu?projekt=g1',
    '/projekte/rezept/presse/bearbeiten',
    '/vorlagen-neu',
  ])('opens %s in the web viewer instead of an unmatched route', (url) => {
    expect(actionUrlToRoute(url)).toEqual({
      pathname: '/(fullscreen)/web-viewer',
      params: { path: url },
    });
  });
});

describe('actionUrlToRoute for Meetings', () => {
  it('opens the list natively and one meeting in the web viewer', () => {
    expect(actionUrlToRoute('/meetings')).toBe('/(focused)/meetings');
    expect(actionUrlToRoute('/meetings/fraktion-abcd23')).toEqual({
      pathname: '/(focused)/web-page',
      params: { path: '/meetings/fraktion-abcd23', title: 'Meeting' },
    });
    expect(actionUrlToRoute('/meetings/fraktion-abcd23/pruefen')).toEqual({
      pathname: '/(fullscreen)/web-viewer',
      params: { path: '/meetings/fraktion-abcd23/pruefen', title: 'Meeting' },
    });
  });

  it('opens the own calendar and the recordings on their native tab', () => {
    for (const url of [
      '/meetings/kalender',
      '/meetings/kalender/',
      '/meetings/kalender/mein',
      '/meetings/kalender/mein/',
    ]) {
      expect(actionUrlToRoute(url)).toEqual({
        pathname: '/(focused)/meetings',
        params: { tab: 'Kalender' },
      });
    }
    expect(actionUrlToRoute('/meetings/aufnahmen')).toEqual({
      pathname: '/(focused)/meetings',
      params: { tab: 'Aufnahmen' },
    });
  });

  it('keeps the entry a calendar link points at, in the web viewer', () => {
    for (const url of [
      '/meetings/kalender/mein?termin=poll%3Atok',
      '/meetings/kalender?termin=poll%3Atok',
      '/meetings/kalender/ortsverband-abcd23?termin=poll%3Atok',
    ]) {
      expect(actionUrlToRoute(url)).toEqual({
        pathname: '/(fullscreen)/web-viewer',
        params: { path: url, title: 'Kalender' },
      });
    }
  });

  it('opens the calendar of a project in its area', () => {
    expect(actionUrlToRoute('/meetings/kalender/ortsverband-abcd23')).toEqual({
      pathname: '/(focused)/projekte/[id]/[bereich]',
      params: { id: 'ortsverband-abcd23', bereich: 'kalender' },
    });
  });

  it('opens what lies deeper in the web viewer, named as a calendar', () => {
    expect(actionUrlToRoute('/meetings/kalender/ortsverband-abcd23/neu')).toEqual({
      pathname: '/(fullscreen)/web-viewer',
      params: { path: '/meetings/kalender/ortsverband-abcd23/neu', title: 'Kalender' },
    });
  });

  it('opens the polls on their tab and names the form for a new one', () => {
    expect(actionUrlToRoute('/meetings/termine')).toEqual({
      pathname: '/(focused)/meetings',
      params: { tab: SCHEDULE_POLL_COPY.plural },
    });
    expect(actionUrlToRoute('/meetings/termine/neu')).toEqual({
      pathname: '/(fullscreen)/web-viewer',
      params: { path: '/meetings/termine/neu', title: SCHEDULE_POLL_COPY.newTitle },
    });
  });
});

describe('actionUrlToRoute for projects', () => {
  it('maps legacy /gruppen/<id> links to the project screen', () => {
    expect(actionUrlToRoute('/gruppen/g1')).toEqual({
      pathname: '/(focused)/projekte/[id]',
      params: { id: 'g1' },
    });
  });

  it('maps a bare /gruppen to the project list', () => {
    expect(actionUrlToRoute('/gruppen')).toBe('/projekte');
  });

  it('pushes /projekte/<id>?beitrag=<share> unchanged so the screen reads beitrag', () => {
    expect(actionUrlToRoute('/projekte/g1?beitrag=s1')).toBe('/projekte/g1?beitrag=s1');
  });
});

describe('actionUrlToRoute for Grüneratoren', () => {
  it('opens a recurring task notification on the task screen', () => {
    expect(actionUrlToRoute('/wiederkehrend?task=t1')).toEqual({
      pathname: '/(focused)/grueneratoren/aufgabe/[id]',
      params: { id: 't1' },
    });
    expect(actionUrlToRoute('/wiederkehrend')).toBe('/(focused)/agents');
  });

  it('opens agent and recipe detail links natively', () => {
    expect(actionUrlToRoute('/agentura/agent/pressestelle-ab12cd')).toEqual({
      pathname: '/(focused)/grueneratoren/agent/[slug]',
      params: { slug: 'pressestelle-ab12cd' },
    });
    expect(actionUrlToRoute('/agentura/skill/presse')).toEqual({
      pathname: '/(focused)/grueneratoren/rezept/[mention]',
      params: { mention: 'presse' },
    });
  });

  it('opens the overview, and the Agentura as the Marktplatz', () => {
    expect(actionUrlToRoute('/grueneratoren')).toBe('/(focused)/agents');
    expect(actionUrlToRoute('/agentura?von=oeffentlich')).toBe('/marktplatz?von=oeffentlich');
    expect(actionUrlToRoute('/agentura?type=recipe')).toBe('/marktplatz?art=rezepte');
    // The old overview shelves still mean the overview.
    expect(actionUrlToRoute('/agentura?cat=meine')).toBe('/(focused)/agents');
  });

  it('routes the Marktplatz and the old sticker Entdecken to the screen that opens the web page', () => {
    expect(actionUrlToRoute('/marktplatz?art=vorlagen')).toBe('/marktplatz?art=vorlagen');
    // A shared item link keeps its item for the web page.
    expect(actionUrlToRoute('/marktplatz?art=agents&item=agent%3Au1')).toBe(
      '/marktplatz?art=agents&item=agent%3Au1'
    );
    expect(actionUrlToRoute('/studio/sticker/entdecken?q=sonne')).toBe(
      '/marktplatz?art=sticker&q=sonne'
    );
  });
});

describe('actionUrlLabel', () => {
  it.each([
    ['/document/abc', 'Dokument öffnen'],
    ['/gruppen/my-project-a1b2c3', 'Projekt öffnen'],
    ['/projekte/42', 'Projekt öffnen'],
    ['/notebooks/mein-notebook-a1b2c3', 'Notebook öffnen'],
    ['/boards/b1', 'Board öffnen'],
    ['/agentura/agent/mein-agent', 'Agent öffnen'],
    ['/agentura/rezept/mein-rezept', 'Rezept öffnen'],
    ['/grueneratoren', 'Öffnen'],
    ['/settings/wolke', 'Öffnen'],
    ['/settings/friends?friend=assistenz', 'Einstellungen öffnen'],
  ])('%s → %s', (url, label) => {
    expect(actionUrlLabel(url)).toBe(label);
  });
});

describe('actionUrlIsOpenable and agents', () => {
  it('routes a friend’s settings to the native screen', () => {
    expect(actionUrlToRoute('/settings/friends?friend=social')).toEqual({
      pathname: '/einstellungen/friend/[friendId]',
      params: { friendId: 'social' },
    });
  });

  it('routes /agents/<slug> to the native agent detail', () => {
    expect(actionUrlToRoute('/agents/mein-agent-a1b2c3')).toEqual({
      pathname: '/(focused)/grueneratoren/agent/[slug]',
      params: { slug: 'mein-agent-a1b2c3' },
    });
  });

  it.each(['/gruppen/42', '/agents/x', '/boards/b1', '/notebooks/n-a1b2c3', '/document/d1'])(
    'opens %s',
    (url) => expect(actionUrlIsOpenable(url)).toBe(true)
  );

  it.each(['/settings/wolke', '/agents/new/x'])('does not open %s', (url) =>
    expect(actionUrlIsOpenable(url)).toBe(false)
  );
});
