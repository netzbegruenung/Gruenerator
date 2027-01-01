import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { BASE_DRAFT, blocksOf } from '../../draft/testDoc';
import { useEditorStore } from '../../stores/editorStore';
import { renderWithDraft } from '../../test/renderWithDraft';

import { BlockPlus } from './BlockPlus';

const first = blocksOf(BASE_DRAFT)[0]!;

describe('BlockPlus', () => {
  beforeEach(() => {
    useEditorStore.setState({ insertTarget: null, sidebarTab: null });
  });

  it('opens the block picker for the place right below its block', async () => {
    const { user } = renderWithDraft(<BlockPlus blockId={first.id} />);
    await user.click(screen.getByRole('button', { name: 'Baustein darunter einfügen' }));
    expect(useEditorStore.getState()).toMatchObject({
      insertTarget: { afterBlockId: first.id },
      sidebarTab: 'bausteine',
    });
  });
});
