import { buildWorkplaceManifest } from '@gruenerator/shared/studio';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { Route, Routes, useNavigate } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { buildFormatPicker } from '../formatGroups';

import { FormatPicker } from './FormatPicker';

import { axe, renderWithProviders, userEvent } from '@/test-utils';

const model = buildFormatPicker(
  buildWorkplaceManifest({ instance: 'production', isAdmin: true }).tiles
);

function BackGesture() {
  const navigate = useNavigate();
  return <button onClick={() => void navigate(-1)}>Zurück</button>;
}

function setup({ phone = false } = {}) {
  Object.defineProperty(window, 'innerWidth', { value: phone ? 390 : 1440, configurable: true });
  const onAction = vi.fn();
  const view = renderWithProviders(
    <Routes>
      <Route
        path="/workplace"
        element={
          <>
            <FormatPicker model={model} query="" onAction={onAction} />
            <BackGesture />
          </>
        }
      />
      <Route path="/studio/ki-schnitt" element={<p>KI-Schnitt-Seite</p>} />
    </Routes>,
    { route: '/workplace' }
  );
  return { ...view, user: userEvent.setup(), onAction };
}

afterEach(() => {
  Object.defineProperty(window, 'innerWidth', { value: 1024, configurable: true });
});

const group = (name: RegExp) => screen.getByRole('button', { name });

describe('FormatPicker on a desktop', () => {
  it('opens one group at a time and closes it on a second click', async () => {
    const { user } = setup();
    expect(screen.queryByRole('dialog')).toBeNull();

    await user.click(group(/^Social Media/));
    const social = within(await screen.findByRole('dialog', { name: 'Social Media' }));
    expect(social.getAllByRole('link')).toHaveLength(6);
    expect(group(/^Social Media/)).toHaveAttribute('aria-expanded', 'true');

    await user.click(group(/^Planung/));
    expect(await screen.findByRole('dialog', { name: 'Planung' })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Social Media' })).toBeNull());

    await user.click(group(/^Planung/));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('works by keyboard and gives the focus back to the group', async () => {
    const { user, onAction } = setup();
    group(/^Dokumente/).focus();

    await user.keyboard('{Enter}');
    const panel = await screen.findByRole('dialog', { name: 'Dokumente' });
    await waitFor(() => expect(panel).toContainElement(document.activeElement as HTMLElement));
    await user.keyboard('{Escape}');
    await waitFor(() => expect(group(/^Dokumente/)).toHaveFocus());
    expect(screen.queryByRole('dialog')).toBeNull();

    await user.keyboard('{Enter}');
    await screen.findByRole('dialog');
    await user.tab();
    await user.keyboard('{Enter}');
    expect(onAction).toHaveBeenCalledExactlyOnceWith('sheet');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('closes on a click beside it', async () => {
    const { user } = setup();
    await user.click(group(/^Video/));
    await screen.findByRole('dialog');
    await user.click(screen.getByRole('heading', { name: 'Für dich' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('has no axe violations with a group open', async () => {
    const { user, baseElement } = setup();
    await user.click(group(/^Web & Newsletter/));
    await screen.findByRole('dialog');
    // The panel is portalled beside the page's landmarks.
    expect(await axe(baseElement, { rules: { region: { enabled: false } } })).toHaveNoViolations();
  });
});

describe('FormatPicker on a phone', () => {
  it('shows „Importieren" beside the five groups', async () => {
    const { user, onAction } = setup({ phone: true });
    await user.click(group(/^Importieren/));
    expect(onAction).toHaveBeenCalledExactlyOnceWith('import');
    expect(group(/^Social Media/)).toHaveAttribute('aria-haspopup', 'dialog');
    expect(screen.queryByText('Beitrag, Story, Sticker')).toBeNull();
  });

  it('opens a sheet that the close button and the back gesture close', async () => {
    const { user } = setup({ phone: true });
    await user.click(group(/^Social Media/));
    const sheet = within(await screen.findByRole('dialog', { name: 'Social Media' }));
    await user.click(sheet.getByRole('button', { name: 'Schließen' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(group(/^Social Media/)).toHaveFocus());

    await user.click(group(/^Planung/));
    await screen.findByRole('dialog', { name: 'Planung' });
    fireEvent.click(screen.getByText('Zurück'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('closes when pulled down far enough, not on a short pull', async () => {
    const { user } = setup({ phone: true });
    await user.click(group(/^Video/));
    const sheet = await screen.findByRole('dialog');
    const pull = (to: number) => {
      const at = (clientY: number) => [{ clientX: 100, clientY }];
      fireEvent.touchStart(sheet, { touches: at(100), changedTouches: at(100) });
      fireEvent.touchMove(sheet, { touches: at(to), changedTouches: at(to) });
      fireEvent.touchEnd(sheet, { changedTouches: at(to) });
    };
    pull(130);
    expect(sheet).toHaveAttribute('data-state', 'open');
    pull(260);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('closes on the choice of a format', async () => {
    const { user, onAction } = setup({ phone: true });
    await user.click(group(/^Planung/));
    await user.click(await screen.findByRole('button', { name: 'Whiteboard' }));
    expect(onAction).toHaveBeenCalledExactlyOnceWith('whiteboard');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    await user.click(group(/^Video/));
    await user.click(await screen.findByRole('link', { name: 'KI-Schnitt' }));
    expect(await screen.findByText('KI-Schnitt-Seite')).toBeInTheDocument();
  });
});
