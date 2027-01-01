import { ContextControls } from '@ggraphic/editor/internal/components/TopBar/ContextControls';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';

import type { BackgroundControls } from '@ggraphic/editor/internal/configs/types';
import type { FloatingModuleState } from '@ggraphic/editor/internal/hooks/useFloatingModuleState';
import type * as MediaPlacement from '@ggraphic/editor/internal/utils/mediaPlacement';

/**
 * Die Hintergrund-Knöpfe der Kontextleiste: Farbfläche und Foto ersetzen den
 * früheren Hintergrund-Tab. Getrieben mit einer `BackgroundControls`-Attrappe,
 * wie sie `config.background` liefert.
 */

vi.mock('@ggraphic/editor/internal/sidebar/UserUploadsProvider', () => {
  const uploads = {
    items: [],
    isLoading: false,
    error: null,
    search: '',
    setSearch: () => {},
    upload: async () => null,
    hasMore: false,
    loadMore: async () => {},
  };
  return { useUserUploads: () => uploads, useOptionalUserUploads: () => uploads };
});

const HANDLERS = {
  handleMoveLayer: () => {},
  handleDuplicate: () => {},
  handleColorSelect: () => {},
  handleOpacityChange: () => {},
  handleFontSizeChange: () => {},
};

const PLANE: FloatingModuleState = { type: 'background', data: { id: 'background' } };
const PHOTO: FloatingModuleState = {
  type: 'image',
  data: { id: 'background-image', isPhoto: true, canCrop: true, opacity: 1 },
};

function controls(overrides: Partial<BackgroundControls> = {}): BackgroundControls {
  return {
    colors: [
      { id: 'green', label: 'Grün', color: '#6CCD87' },
      { id: 'sand', label: 'Sand', color: '#F5F1E9' },
    ],
    currentColor: '#6CCD87',
    onColorChange: vi.fn(),
    onImageChange: vi.fn(),
    ...overrides,
  };
}

function renderBar(
  module: FloatingModuleState,
  background: BackgroundControls,
  onDeselect = vi.fn(),
  { handleCropImage = vi.fn(), isCropping = false, onOpenColor = vi.fn() } = {}
) {
  render(
    <ContextControls
      selectedElement={module.data.id}
      activeFloatingModule={module}
      canMoveUp
      canMoveDown
      canDuplicate={false}
      isCropping={isCropping}
      handlers={{ ...HANDLERS, handleCropImage, onOpenColor }}
      background={background}
      onDeselect={onDeselect}
    />
  );
  return onDeselect;
}

describe('Farbfläche ausgewählt', () => {
  it('zeigt Farbe und Bild, aber weder Deckkraft noch Ebenen noch Duplizieren', () => {
    renderBar(PLANE, controls());
    expect(screen.getByLabelText('Farbe ändern')).toBeInTheDocument();
    expect(screen.getByLabelText('Bild (Hintergrundbild)')).toBeInTheDocument();
    expect(screen.queryByTitle('Ebene nach oben')).toBeNull();
    expect(screen.queryByLabelText('Duplizieren (Strg+D)')).toBeNull();
    expect(screen.queryByRole('slider')).toBeNull();
  });

  it('öffnet für die Farbe das Farbpanel; die Felder stehen dort', async () => {
    const onOpenColor = vi.fn();
    renderBar(PLANE, controls(), vi.fn(), { onOpenColor });
    await userEvent.click(screen.getByLabelText('Farbe ändern'));
    expect(onOpenColor).toHaveBeenCalledOnce();
    expect(screen.queryByTitle('Sand')).toBeNull();
  });

  it('holt ein ausgeblendetes Foto zurück (freeform)', async () => {
    const onRestoreImage = vi.fn();
    renderBar(PLANE, controls({ onRestoreImage }));
    await userEvent.click(screen.getByText('Foto zurück'));
    expect(onRestoreImage).toHaveBeenCalledOnce();
  });
});

describe('Foto ausgewählt', () => {
  const photo = (overrides: Partial<BackgroundControls> = {}) =>
    controls({
      currentImageSrc: '/api/share/abc/download',
      scale: 1.2,
      onScaleChange: vi.fn(),
      ...overrides,
    });

  it('zeigt Ersetzen, Farbe, Zoom, Ausschnitt und Entfernen, aber keine Ebenen', () => {
    renderBar(PHOTO, photo());
    expect(screen.getByLabelText('Ersetzen (Hintergrundbild)')).toBeInTheDocument();
    expect(screen.getByLabelText('Farbe ändern')).toBeInTheDocument();
    expect(screen.getByLabelText('Bild zoomen')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ausschnitt anpassen' })).toHaveTextContent(
      'Ausschnitt'
    );
    expect(screen.getByLabelText('Hintergrundbild entfernen')).toBeInTheDocument();
    expect(screen.queryByTitle('Ebene nach oben')).toBeNull();
  });

  it('schaltet den Ausschnitt-Modus über den Knopf', async () => {
    const handleCropImage = vi.fn();
    renderBar(PHOTO, photo(), vi.fn(), { handleCropImage });
    const button = screen.getByRole('button', { name: 'Ausschnitt anpassen' });
    expect(button).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(button);
    expect(handleCropImage).toHaveBeenCalledOnce();
  });

  it('zeigt den aktiven Ausschnitt-Modus als gedrückt', () => {
    renderBar(PHOTO, photo(), vi.fn(), { isCropping: true });
    expect(screen.getByRole('button', { name: 'Ausschnitt anpassen' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
  });

  it('zeigt keinen Ausschnitt, wenn das Foto weder ziehbar noch zoombar ist', () => {
    renderBar({ ...PHOTO, data: { ...PHOTO.data, canCrop: false } }, photo());
    expect(screen.queryByRole('button', { name: 'Ausschnitt anpassen' })).toBeNull();
  });

  it('entfernt das Foto und hebt die Auswahl auf', async () => {
    const background = photo();
    const onDeselect = renderBar(PHOTO, background);
    await userEvent.click(screen.getByLabelText('Hintergrundbild entfernen'));
    expect(background.onImageChange).toHaveBeenCalledWith(null, undefined, null);
    expect(onDeselect).toHaveBeenCalledOnce();
  });

  it('öffnet auch beim Foto das Farbpanel (dort ersetzt oder behält eine Farbe das Foto)', async () => {
    const onOpenColor = vi.fn();
    renderBar(PHOTO, photo(), vi.fn(), { onOpenColor });
    await userEvent.click(screen.getByLabelText('Farbe ändern'));
    expect(onOpenColor).toHaveBeenCalledOnce();
  });
});

vi.mock('@ggraphic/editor/internal/utils/mediaPlacement', async (importOriginal) => ({
  ...(await importOriginal<typeof MediaPlacement>()),
  fetchShareImageFile: async () => new File(['x'], 'foto.jpg'),
}));

describe('eigenes Bild ausgewählt', () => {
  it('„Als Hintergrund" entfernt genau das geklickte Bild, auch wenn die Auswahl inzwischen wechselt', async () => {
    const onRemoveUserImage = vi.fn();
    const background = controls();
    const { rerender } = render(
      <ContextControls
        selectedElement="user-image-1"
        activeFloatingModule={userImage('/api/share/abc/download')}
        canMoveUp
        canMoveDown
        canDuplicate
        handlers={HANDLERS}
        background={background}
        onRemoveUserImage={onRemoveUserImage}
      />
    );
    await userEvent.click(screen.getByText('Als Hintergrund'));
    // Auswahl springt weiter, bevor der Abruf fertig ist.
    rerender(
      <ContextControls
        selectedElement="shape-9"
        activeFloatingModule={{ type: 'shape', data: { id: 'shape-9', fill: '#000' } }}
        canMoveUp
        canMoveDown
        canDuplicate
        handlers={HANDLERS}
        background={background}
        onRemoveUserImage={onRemoveUserImage}
      />
    );
    await vi.waitFor(() => expect(onRemoveUserImage).toHaveBeenCalledWith('user-image-1'));
    expect(onRemoveUserImage).not.toHaveBeenCalledWith('shape-9');
    expect(background.onImageChange).toHaveBeenCalledWith(
      expect.any(File),
      '/api/share/abc/download',
      null
    );
  });

  const userImage = (src: string): FloatingModuleState => ({
    type: 'user-image',
    data: { id: 'user-image-1', src, fileName: 'foto.jpg', opacity: 1 },
  });

  it('bietet „Als Hintergrund" für ein dauerhaft gespeichertes Bild', () => {
    render(
      <ContextControls
        selectedElement="user-image-1"
        activeFloatingModule={userImage('/api/share/abc/download')}
        canMoveUp
        canMoveDown
        canDuplicate
        handlers={HANDLERS}
        onRemoveUserImage={vi.fn()}
        background={controls()}
      />
    );
    expect(screen.getByText('Als Hintergrund')).toBeInTheDocument();
  });

  it('nicht für eine blob:-Vorschau, die das Neuladen nicht überlebt', () => {
    render(
      <ContextControls
        selectedElement="user-image-1"
        activeFloatingModule={userImage('blob:http://localhost/1')}
        canMoveUp
        canMoveDown
        canDuplicate
        handlers={HANDLERS}
        onRemoveUserImage={vi.fn()}
        background={controls()}
      />
    );
    expect(screen.queryByText('Als Hintergrund')).toBeNull();
  });
});

describe('Unsplash-Foto', () => {
  const credit = {
    photographer: 'Jane Doe',
    profileUrl: 'https://unsplash.com/@jane?utm_source=gruenerator&utm_medium=referral',
    photoUrl: 'https://unsplash.com/photos/abc?utm_source=gruenerator&utm_medium=referral',
    downloadLocation: 'https://api.unsplash.com/photos/abc/download',
  };
  const hotlink = 'https://images.unsplash.com/photo-abc?ixid=1';

  it('„Als Hintergrund" nimmt den Bildnachweis mit', async () => {
    const background = controls();
    render(
      <ContextControls
        selectedElement="user-image-1"
        activeFloatingModule={{
          type: 'user-image',
          data: { id: 'user-image-1', src: hotlink, fileName: 'foto.jpg', attribution: credit },
        }}
        canMoveUp
        canMoveDown
        canDuplicate
        handlers={HANDLERS}
        background={background}
        onRemoveUserImage={vi.fn()}
      />
    );
    await userEvent.click(screen.getByText('Als Hintergrund'));
    await vi.waitFor(() =>
      expect(background.onImageChange).toHaveBeenCalledWith(expect.any(File), hotlink, credit)
    );
  });

  it('zeigt den Bildnachweis, solange das Hintergrundfoto ausgewählt ist', () => {
    renderBar(PHOTO, controls({ currentImageSrc: hotlink, imageAttribution: credit }));
    expect(screen.getByRole('link', { name: 'Jane Doe' })).toHaveAttribute(
      'href',
      credit.profileUrl
    );
    expect(screen.getByRole('link', { name: 'Unsplash' })).toBeInTheDocument();
  });
});
