/**
 * Die Frage nach der Friends-Community kommt nur, solange die
 * Person nicht entschieden hat, und höchstens einmal je Sitzung; ihre Antwort
 * geht unverändert an den Store.
 */
import { act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import FriendsShareConsentDialog from './FriendsShareConsentDialog';
import { promptFriendsShareConsent, useFriendsSharePrompt } from './friendsSharePrompt';

import { useAuthStore } from '@/stores/authStore';
import { axe, renderWithProviders, screen, waitFor } from '@/test-utils';

const setConsent = vi.fn((_granted: boolean) => Promise.resolve(true));

function signIn(consent: boolean | null) {
  useAuthStore.setState({
    user: { id: 'u1', friends_share_consent: consent } as never,
    setFriendsShareConsent: setConsent,
  });
}

describe('FriendsShareConsentDialog', () => {
  beforeEach(() => {
    setConsent.mockClear();
    useFriendsSharePrompt.setState({ open: false, dismissed: false });
  });

  it('fragt nicht, wenn die Person schon entschieden hat', () => {
    signIn(false);
    promptFriendsShareConsent();
    expect(useFriendsSharePrompt.getState().open).toBe(false);
  });

  it('gibt die Antwort weiter und fragt in derselben Sitzung nicht noch einmal', async () => {
    signIn(null);
    const { container } = renderWithProviders(<FriendsShareConsentDialog />);
    act(() => promptFriendsShareConsent());

    expect(
      await screen.findByRole('dialog', { name: 'Möchtest Du mit der Friends-Community teilen?' })
    ).toBeInTheDocument();
    expect(await axe(container.ownerDocument.body)).toHaveNoViolations();

    await userEvent.click(screen.getByRole('button', { name: 'Nein, danke' }));
    expect(setConsent).toHaveBeenCalledWith(false);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    act(() => promptFriendsShareConsent());
    expect(useFriendsSharePrompt.getState().open).toBe(false);
  });
});
