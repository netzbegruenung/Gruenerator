import { ARTIFACT_TYPE_META } from '@gruenerator/shared/docs';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { axe } from '../../test-utils';

import { ArtifactPanelHeader } from './ArtifactPanelHeader';
import { panelKindMeta } from './panelKind';

describe('ArtifactPanelHeader', () => {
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

  it('panelKindMeta nimmt für Dokument-Arten ARTIFACT_TYPE_META', () => {
    expect(panelKindMeta('pdf')).toBe(ARTIFACT_TYPE_META.pdf);
    expect(panelKindMeta('karussell').label).toBe('Karussell');
    expect(panelKindMeta('research').label).toBe('Recherche');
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
