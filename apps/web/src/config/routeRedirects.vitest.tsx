/**
 * The `/notebook/:id` → `/notebooks/:id` hop used to rebuild the target from the
 * id alone, dropping the query string and the router state along the way. A
 * notebook thread row links with `?thread=<id>`, so the conversation id never
 * reached the page and every such link opened a blank start page instead.
 */
import { render, screen } from '@testing-library/react';
import { Suspense, type ComponentType } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { describe, expect, it } from 'vitest';

import {
  LegacyNotebookIdRedirectComponent,
  LegacyRecipeEditorRedirectComponent,
  RetiredStudioCategoryRedirectComponent,
  VorlagenMeineRedirectComponent,
  routes,
} from './routes';
import { StickerDiscoverRedirectComponent } from './StickerDiscoverRedirect';

function LandingProbe() {
  const location = useLocation();
  return (
    <div>
      <span data-testid="path">{location.pathname}</span>
      <span data-testid="search">{location.search}</span>
      <span data-testid="state">{JSON.stringify(location.state)}</span>
    </div>
  );
}

function renderRedirectFrom(entry: string, state?: unknown) {
  render(
    <MemoryRouter initialEntries={[state === undefined ? entry : { pathname: entry, state }]}>
      <Routes>
        <Route path="/notebook/:id" element={<LegacyNotebookIdRedirectComponent />} />
        <Route path="/notebooks/:idOrSlug" element={<LandingProbe />} />
      </Routes>
    </MemoryRouter>
  );
}

describe('LegacyNotebookIdRedirect', () => {
  it('keeps the thread the link points at', () => {
    renderRedirectFrom('/notebook/abc-123?thread=t-42');
    expect(screen.getByTestId('path')).toHaveTextContent('/notebooks/abc-123');
    expect(screen.getByTestId('search')).toHaveTextContent('?thread=t-42');
  });

  it('carries the router state across the hop', () => {
    // How the sidebar resumes a locally cached notebook conversation.
    renderRedirectFrom('/notebook/abc-123', { resumeNotebookChat: true });
    expect(screen.getByTestId('state')).toHaveTextContent('{"resumeNotebookChat":true}');
  });

  it('still redirects a bare legacy link', () => {
    renderRedirectFrom('/notebook/abc-123');
    expect(screen.getByTestId('path')).toHaveTextContent('/notebooks/abc-123');
    expect(screen.getByTestId('search')).toBeEmptyDOMElement();
  });
});

describe('VorlagenMeineRedirect', () => {
  function renderMeine(entry: string) {
    render(
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route path="/vorlagen/meine" element={<VorlagenMeineRedirectComponent />} />
          <Route path="/vorlagen" element={<LandingProbe />} />
        </Routes>
      </MemoryRouter>
    );
  }

  it('opens the gallery with the Meine-Vorlagen filter', () => {
    renderMeine('/vorlagen/meine');
    expect(screen.getByTestId('path')).toHaveTextContent('/vorlagen');
    expect(screen.getByTestId('search')).toHaveTextContent('?cat=meine');
  });

  it('keeps other query parameters', () => {
    renderMeine('/vorlagen/meine?utm=mail');
    expect(screen.getByTestId('search')).toHaveTextContent('?utm=mail&cat=meine');
  });
});

describe('RetiredStudioCategoryRedirect', () => {
  function renderStudioRedirectFrom(entry: string) {
    render(
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route path="/studio/:category" element={<RetiredStudioCategoryRedirectComponent />} />
          <Route
            path="/studio/:category/:type"
            element={<RetiredStudioCategoryRedirectComponent />}
          />
          <Route path="/workplace" element={<LandingProbe />} />
          <Route path="/vorlagen" element={<LandingProbe />} />
          <Route path="/studio/bild" element={<LandingProbe />} />
        </Routes>
      </MemoryRouter>
    );
  }

  it('sends the retired profile-picture template to the Profilbild tool', async () => {
    const entry = routes.find((r) => r.path === '/studio/templates/profilbild');
    const Redirect = entry!.component as ComponentType;
    render(
      <MemoryRouter initialEntries={['/studio/templates/profilbild']}>
        <Suspense fallback={null}>
          <Routes>
            <Route path="/studio/templates/profilbild" element={<Redirect />} />
            <Route path="/studio/profilbild" element={<LandingProbe />} />
          </Routes>
        </Suspense>
      </MemoryRouter>
    );
    expect(await screen.findByTestId('path')).toHaveTextContent('/studio/profilbild');
  });

  it.each(['/studio/templates', '/studio/templates/dreizeilen'])(
    'sends %s to the Grünerator-Vorlagen',
    (entry) => {
      renderStudioRedirectFrom(entry);
      expect(screen.getByTestId('path')).toHaveTextContent('/vorlagen');
    }
  );

  it.each(['/studio/ki-alt', '/studio/unknown/type'])('sends %s to the Workplace', (entry) => {
    renderStudioRedirectFrom(entry);
    expect(screen.getByTestId('path')).toHaveTextContent(/^\/workplace$/);
  });
});

describe('StickerDiscoverRedirect', () => {
  function renderDiscover(entry: string) {
    render(
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route path="/studio/sticker/entdecken" element={<StickerDiscoverRedirectComponent />} />
          <Route path="/marktplatz" element={<LandingProbe />} />
        </Routes>
      </MemoryRouter>
    );
  }

  it('opens the Sticker tab of the Marktplatz', () => {
    renderDiscover('/studio/sticker/entdecken');
    expect(screen.getByTestId('path')).toHaveTextContent('/marktplatz');
    expect(screen.getByTestId('search')).toHaveTextContent('?art=sticker');
  });

  it('keeps the search', () => {
    renderDiscover('/studio/sticker/entdecken?q=sonne');
    expect(screen.getByTestId('search')).toHaveTextContent('?art=sticker&q=sonne');
  });
});

describe('LegacyRecipeEditorRedirect', () => {
  function renderRecipeRedirectFrom(entry: string, state?: unknown) {
    render(
      <MemoryRouter initialEntries={[state === undefined ? entry : { pathname: entry, state }]}>
        <Routes>
          <Route path="/agentura/rezept/neu" element={<LegacyRecipeEditorRedirectComponent />} />
          <Route
            path="/agentura/rezept/:mention/bearbeiten"
            element={<LegacyRecipeEditorRedirectComponent />}
          />
          <Route path="/projekte/rezept/neu" element={<LandingProbe />} />
          <Route path="/projekte/rezept/:mention/bearbeiten" element={<LandingProbe />} />
        </Routes>
      </MemoryRouter>
    );
  }

  it('keeps ?projekt= on the way to /projekte/rezept/neu', () => {
    renderRecipeRedirectFrom('/agentura/rezept/neu?projekt=g1');
    expect(screen.getByTestId('path')).toHaveTextContent('/projekte/rezept/neu');
    expect(screen.getByTestId('search')).toHaveTextContent('?projekt=g1');
  });

  it('carries the chat answer from „Als Rezept speichern" across the hop', () => {
    renderRecipeRedirectFrom('/agentura/rezept/neu', { fromAnswer: { text: 'Hallo' } });
    expect(screen.getByTestId('state')).toHaveTextContent('{"fromAnswer":{"text":"Hallo"}}');
  });

  it('moves the edit page with its mention', () => {
    renderRecipeRedirectFrom('/agentura/rezept/pm%2Fkurz/bearbeiten');
    expect(screen.getByTestId('path')).toHaveTextContent('/projekte/rezept/pm%2Fkurz/bearbeiten');
  });
});

describe('Alte Briefing-Pfade', () => {
  it.each([
    ['/briefing?karte=keywords&locale=at', '?karte=keywords&locale=at'],
    ['/briefing?land=hessen', '?land=hessen'],
    ['/trends', '?karte=trends'],
    ['/watcher', '?karte=gruene'],
    ['/feed', '?karte=landesverbaende'],
    ['/experiments/monitor/themen', '?karte=themen'],
  ])('%s → /friends%s', async (entry, search) => {
    const path = entry.split('?')[0];
    const Redirect = routes.find((r) => r.path === path)!.component as ComponentType;
    render(
      <MemoryRouter initialEntries={[entry]}>
        <Suspense fallback={null}>
          <Routes>
            <Route path={path} element={<Redirect />} />
            <Route path="/friends" element={<LandingProbe />} />
          </Routes>
        </Suspense>
      </MemoryRouter>
    );
    expect(await screen.findByTestId('path')).toHaveTextContent('/friends');
    expect(screen.getByTestId('search').textContent).toBe(search);
  });

  it('führt /friends als eigene Seite', () => {
    expect(routes.find((r) => r.path === '/friends')).toMatchObject({
      title: 'Friends',
      layoutMode: 'sidebarOnly',
    });
  });
});
