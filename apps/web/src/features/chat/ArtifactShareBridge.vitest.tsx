import { useDocsAdapter } from '@gruenerator/docs';
import { act, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ArtifactShareBridge, requestArtifactShare } from './ArtifactShareBridge';

vi.mock('../docs/OfficeShareDialog', () => ({
  OfficeShareDialog: ({ target }: { target: { id: string } }) => {
    useDocsAdapter();
    return <div data-testid="office-share">{target.id}</div>;
  },
}));
vi.mock('../image-studio/components/ShareCanvasDialog', () => ({
  ShareCanvasDialog: () => null,
}));

describe('ArtifactShareBridge', () => {
  it('renders the document share dialog inside a DocsProvider', async () => {
    render(<ArtifactShareBridge />);
    act(() => {
      requestArtifactShare({
        kind: 'document',
        documentId: 'doc-1',
        title: 'Titel',
        subtype: 'text',
      });
    });
    expect(await screen.findByTestId('office-share', {}, { timeout: 30000 })).toHaveTextContent(
      'doc-1'
    );
  }, 60000);
});
