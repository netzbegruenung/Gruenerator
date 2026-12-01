import { DropdownMenu, DropdownMenuContent } from '@gruenerator/ui';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { useArtifactLiveStore, type ActiveArtifact } from '../../stores/artifactLiveStore';
import { useSharepicLiveStore } from '../../stores/sharepicLiveStore';
import { axe } from '../../test-utils';

import { useDuplicatingStore } from './artifactActions';
import { ArtifactSwitcherMenu } from './ArtifactSwitcherMenu';

function doc(id: string, title: string): ActiveArtifact {
  return { id, type: 'document', documentId: id, subtype: 'doc', title, url: `/office/${id}` };
}

function open(currentKey: string) {
  return render(
    <DropdownMenu open>
      <DropdownMenuContent>
        <ArtifactSwitcherMenu currentKey={currentKey} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

beforeEach(() => {
  useArtifactLiveStore.setState({ activeArtifact: null, expanded: false, history: [] });
  useSharepicLiveStore.setState({ activeVariant: null });
  const s = useArtifactLiveStore.getState();
  s.setActiveArtifact(doc('a', 'Bericht'));
  s.setActiveArtifact(doc('b', 'Konzept'));
  useSharepicLiveStore.getState().setActiveVariant({
    variantId: 'v1',
    canvasId: null,
    canvasType: 'dreizeilen',
    initialProps: {},
  });
});

// A portaled menu sits outside any landmark; the page-level region rule says nothing about it.
const NO_REGION = { rules: { region: { enabled: false } } };

describe('ArtifactSwitcherMenu', () => {
  it('lists every artifact, checks the current one, falls back to "Sharepic"', () => {
    open('v1');
    expect(screen.getAllByRole('menuitemcheckbox')).toHaveLength(3);
    expect(screen.getByRole('menuitemcheckbox', { name: 'Sharepic' })).toHaveAttribute(
      'aria-checked',
      'true'
    );
    expect(screen.getByRole('menuitemcheckbox', { name: 'Bericht' })).toHaveAttribute(
      'aria-checked',
      'false'
    );
  });

  it('opens the clicked artifact', () => {
    open('v1');
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Bericht' }));
    expect(useArtifactLiveStore.getState().activeArtifact?.id).toBe('a');
    expect(useSharepicLiveStore.getState().activeVariant).toBeNull();
  });

  it('offers "In neuem Tab öffnen" only for the open document', () => {
    const { unmount } = open('v1');
    expect(screen.queryByText('In neuem Tab öffnen')).toBeNull();
    unmount();
    open('b');
    expect(screen.getByRole('menuitem', { name: /In neuem Tab öffnen/ })).toHaveAttribute(
      'href',
      '/office/b'
    );
  });

  it('offers rename and duplicate for a document, not for a research log', () => {
    const { unmount } = open('b');
    expect(screen.getByRole('menuitem', { name: /Umbenennen/ })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /Duplizieren/ })).toBeInTheDocument();
    unmount();
    useArtifactLiveStore.getState().setActiveArtifact({
      id: 'r1',
      type: 'research_log',
      title: 'Recherche',
      plan: [],
      steps: [],
      status: 'running',
    });
    open('r1');
    expect(screen.queryByRole('menuitem', { name: /Umbenennen/ })).toBeNull();
    expect(screen.queryByRole('menuitem', { name: /Duplizieren/ })).toBeNull();
  });

  it('offers Duplizieren but no Umbenennen for a sharepic variant', () => {
    useSharepicLiveStore.getState().setActiveVariant({
      variantId: 'v2',
      canvasId: 'c9',
      canvasType: 'dreizeilen',
      initialProps: {},
    });
    open('v2');
    expect(screen.queryByRole('menuitem', { name: /Umbenennen/ })).toBeNull();
    expect(screen.getByRole('menuitem', { name: /Duplizieren/ })).toBeInTheDocument();
  });

  it('disables Duplizieren while a copy is in flight', () => {
    useDuplicatingStore.setState({ pending: true });
    open('b');
    expect(screen.getByRole('menuitem', { name: /Duplizieren/ })).toHaveAttribute(
      'aria-disabled',
      'true'
    );
    useDuplicatingStore.setState({ pending: false });
  });

  it('has no axe violations', async () => {
    open('b');
    expect(await axe(document.body, NO_REGION)).toHaveNoViolations();
  });
});
