import { type PdfEdits } from '@gruenerator/contracts';
import { PDF_LOCAL_ORIGIN, seedPdfYdoc } from '@gruenerator/contracts/pdf-editor-ydoc';
import { beforeEach, describe, expect, it } from 'vitest';
import * as Y from 'yjs';

import { act, renderWithProviders, screen } from '../../../test-utils';
import { setFieldValue as setFieldValueMutation } from '../mutations/fields';
import { usePdfUiStore } from '../pdfUiStore';
import { baseEdits, PAGE_ID } from '../testFixtures';
import { usePdfEdits } from '../usePdfEdits';

import { FieldLayer } from './FieldOverlay';

function Harness({ ydoc, scale }: { ydoc: Y.Doc; scale: number }) {
  const edits = usePdfEdits(ydoc);
  if (!edits) return null;
  const page = { pageId: PAGE_ID, index: 0, width: 595, height: 842, rotation: 0 as const, scale };
  return (
    <div className="pdfe-overlay">
      <FieldLayer page={page} ctx={{ ydoc, edits, readOnly: false }} />
    </div>
  );
}

describe('FieldLayer value preview', () => {
  beforeEach(() => usePdfUiStore.getState().setMode('fill'));

  it('left-aligns the value with a 2 pt inset like the export', async () => {
    const doc = new Y.Doc();
    const edits: PdfEdits = {
      ...baseEdits,
      fields: [{ ...baseEdits.fields[0]!, origin: 'anchor', label: 'Ort' }],
    };
    seedPdfYdoc(doc, edits);
    renderWithProviders(<Harness ydoc={doc} scale={2} />);
    act(() => setFieldValueMutation(doc, 'f1', 'Berlin', PDF_LOCAL_ORIGIN));
    const button = await screen.findByRole('button', { name: /Ort/ });
    const value = await screen.findByText('Berlin');
    expect(button.className).toContain('justify-start');
    expect(value).toHaveStyle({ paddingLeft: '4px' });
  });
});
