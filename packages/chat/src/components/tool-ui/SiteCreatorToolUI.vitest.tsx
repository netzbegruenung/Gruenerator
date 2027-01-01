import { render, screen } from '@testing-library/react';
import { type ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@assistant-ui/react', () => ({ useAuiState: () => null }));

import { CreatedSitePreviewContext } from '../../context/SiteFormPreviewContext';
import { resolveToolEntry } from '../../lib/toolRegistry';

import { grueneratorToolkit } from './GrueneratorToolUIs';

function Preview({ handle }: { handle: string }) {
  return <div data-testid="preview">{handle}</div>;
}

function renderTool(name: string, result: unknown, preview = true) {
  const Render = grueneratorToolkit[name]!.render!;
  const props = {
    toolCallId: 'c1',
    toolName: name,
    args: {},
    argsText: '',
    status: { type: 'complete' },
    result,
    addResult: () => {},
  } as unknown as ComponentProps<typeof Render>;
  return render(
    <CreatedSitePreviewContext.Provider value={preview ? Preview : null}>
      <Render {...props} />
    </CreatedSitePreviewContext.Provider>
  );
}

const CREATED = {
  ok: true,
  titel: 'Kim Beispiel',
  adresse: 'kim-karte',
  form: 'card',
  design: 'karte',
  editor_link: '/sites/kim-karte',
};

describe.each(['site_anlegen', 'site_form_anlegen'])('%s with a result', (name) => {
  it('shows title, preview and the way to the editor', () => {
    renderTool(name, CREATED);
    expect(screen.getByText('Kim Beispiel')).toBeInTheDocument();
    expect(screen.getByTestId('preview')).toHaveTextContent('kim-karte');
    expect(screen.getByRole('link', { name: /Im Editor öffnen/ })).toHaveAttribute(
      'href',
      '/sites/kim-karte'
    );
  });

  it('keeps title and link without a preview', () => {
    renderTool(name, CREATED, false);
    expect(screen.getByRole('link', { name: /Im Editor öffnen/ })).toBeInTheDocument();
  });

  it('shows no page card after an error', () => {
    renderTool(name, { error: 'Nichts ist angelegt.' });
    expect(screen.queryByRole('link', { name: /Im Editor öffnen/ })).toBeNull();
    expect(screen.queryByTestId('preview')).toBeNull();
  });
});

describe('site_form_anlegen while the person still chooses', () => {
  const waiting = { ok: true, status: 'wartet_auf_auswahl' };

  it('draws no page card', () => {
    renderTool('site_form_anlegen', waiting);
    expect(screen.queryByRole('link', { name: /Im Editor öffnen/ })).toBeNull();
  });

  it('does not report a page as created', () => {
    expect(resolveToolEntry('site_form_anlegen').parse({}, waiting)).toMatchObject({
      text: 'Wartet auf deine Auswahl',
    });
  });
});
