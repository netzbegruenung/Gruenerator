import { ARTIFACT_TYPE_META } from '@gruenerator/shared/docs';
import { DropdownMenuItem } from '@gruenerator/ui';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useArtifactLiveStore } from '../../stores/artifactLiveStore';
import { axe } from '../../test-utils';

import { ArtifactPanelHeader } from './ArtifactPanelHeader';
import { panelKindMeta } from './panelKind';

// A portaled menu sits outside any landmark; the page-level region rule says nothing about it.
const NO_REGION = { rules: { region: { enabled: false } } };

describe('ArtifactPanelHeader', () => {
  beforeEach(() => {
    useArtifactLiveStore.setState({ expanded: false });
  });

  it('Vollbild-Knopf schaltet expanded, Escape beendet es', () => {
    render(<ArtifactPanelHeader kind="doc" title="T" onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Vollbild' }));
    expect(useArtifactLiveStore.getState().expanded).toBe(true);
    expect(screen.getByRole('button', { name: 'Vollbild beenden' })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(useArtifactLiveStore.getState().expanded).toBe(false);
  });

  it('Escape mit defaultPrevented lässt Vollbild stehen', () => {
    render(<ArtifactPanelHeader kind="doc" title="T" onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Vollbild' }));
    const first = (e: KeyboardEvent) => e.preventDefault();
    document.addEventListener('keydown', first, true);
    fireEvent.keyDown(document, { key: 'Escape' });
    document.removeEventListener('keydown', first, true);
    expect(useArtifactLiveStore.getState().expanded).toBe(true);
  });

  it('compact blendet den Vollbild-Knopf aus', () => {
    render(<ArtifactPanelHeader kind="doc" title="T" compact onClose={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Vollbild' })).toBeNull();
  });

  it('zeigt Titel, Art-Label und Schließen', () => {
    const onClose = vi.fn();
    render(<ArtifactPanelHeader kind="sheet" title="Budget Sommerfest" onClose={onClose} />);
    expect(screen.getByText('Budget Sommerfest')).toBeInTheDocument();
    expect(screen.getByText('Tabelle')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Seitenleiste schließen' }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('subtitle ersetzt das Art-Label', () => {
    render(
      <ArtifactPanelHeader
        kind="sharepic"
        title="Titel"
        subtitle="Sharepic · 4:5"
        onClose={vi.fn()}
      />
    );
    expect(screen.getByText('Sharepic · 4:5')).toBeInTheDocument();
    expect(screen.queryByText('Sharepic')).toBeNull();
  });

  it('compact blendet actions aus, primaryAction bleibt', () => {
    render(
      <ArtifactPanelHeader
        kind="doc"
        title="T"
        compact
        actions={<button>Teilen</button>}
        primaryAction={<button>Herunterladen</button>}
        onClose={vi.fn()}
      />
    );
    expect(screen.queryByText('Teilen')).toBeNull();
    expect(screen.getByText('Herunterladen')).toBeInTheDocument();
  });

  it('macht den Titel nur mit menu zum Menü-Auslöser', () => {
    const { rerender } = render(
      <ArtifactPanelHeader kind="doc" title="Mein Titel" onClose={vi.fn()} />
    );
    expect(screen.queryByRole('button', { name: /Mein Titel/ })).toBeNull();
    rerender(
      <ArtifactPanelHeader
        kind="doc"
        title="Mein Titel"
        menu={<div>Inhalt</div>}
        onClose={vi.fn()}
      />
    );
    expect(screen.getByRole('button', { name: /Mein Titel/ })).toBeInTheDocument();
  });

  it('öffnet das Menü über den Titel', () => {
    render(
      <ArtifactPanelHeader
        kind="doc"
        title="Mein Titel"
        menu={<DropdownMenuItem>Anderes Artefakt</DropdownMenuItem>}
        onClose={vi.fn()}
      />
    );
    expect(screen.queryByText('Anderes Artefakt')).toBeNull();
    fireEvent.pointerDown(screen.getByRole('button', { name: /Mein Titel/ }), {
      button: 0,
      ctrlKey: false,
    });
    expect(screen.getByRole('menuitem', { name: 'Anderes Artefakt' })).toBeInTheDocument();
  });

  it('panelKindMeta nimmt für Dokument-Arten ARTIFACT_TYPE_META', () => {
    expect(panelKindMeta('pdf')).toBe(ARTIFACT_TYPE_META.pdf);
    expect(panelKindMeta('karussell').label).toBe('Karussell');
    expect(panelKindMeta('research').label).toBe('Recherche');
  });

  it('hat auch mit geöffnetem Menü keine axe-Verstöße', async () => {
    render(
      <ArtifactPanelHeader
        kind="doc"
        title="Bericht"
        menu={<DropdownMenuItem>Anderes Artefakt</DropdownMenuItem>}
        onClose={vi.fn()}
      />
    );
    fireEvent.pointerDown(screen.getByRole('button', { name: /Bericht/ }), { button: 0 });
    expect(screen.getByRole('menu')).toBeInTheDocument();
    expect(await axe(document.body, NO_REGION)).toHaveNoViolations();
  });

  it('hat keine axe-Verstöße', async () => {
    const { container } = render(
      <ArtifactPanelHeader
        kind="pdf"
        title="Bericht"
        primaryAction={<button>Herunterladen</button>}
        onClose={vi.fn()}
      />
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});
