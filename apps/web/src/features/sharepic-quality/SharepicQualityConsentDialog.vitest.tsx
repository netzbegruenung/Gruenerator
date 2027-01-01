/**
 * Die Frage nach den Sharepics zur Qualitätskontrolle kommt nur, solange die
 * Person nicht entschieden hat, und höchstens einmal je Sitzung; ihre Antwort
 * geht unverändert an den Store.
 */
import { act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import SharepicQualityConsentDialog from './SharepicQualityConsentDialog';
import { promptSharepicQualityConsent, useSharepicQualityPrompt } from './sharepicQualityPrompt';

import { useAuthStore } from '@/stores/authStore';
import { axe, renderWithProviders, screen, waitFor } from '@/test-utils';

const setConsent = vi.fn((_granted: boolean) => Promise.resolve(true));

function signIn(consent: boolean | null) {
  useAuthStore.setState({
    user: { id: 'u1', sharepic_quality_consent: consent } as never,
    setSharepicQualityConsent: setConsent,
  });
}

describe('SharepicQualityConsentDialog', () => {
  beforeEach(() => {
    setConsent.mockClear();
    useSharepicQualityPrompt.setState({ open: false, dismissed: false });
  });

  it('fragt nicht, wenn die Person schon entschieden hat', () => {
    signIn(false);
    promptSharepicQualityConsent();
    expect(useSharepicQualityPrompt.getState().open).toBe(false);
  });

  it('gibt die Antwort weiter und fragt in derselben Sitzung nicht noch einmal', async () => {
    signIn(null);
    const { container } = renderWithProviders(<SharepicQualityConsentDialog />);
    act(() => promptSharepicQualityConsent());

    expect(
      await screen.findByRole('dialog', { name: 'Dürfen wir Deine Sharepics anschauen?' })
    ).toBeInTheDocument();
    expect(await axe(container.ownerDocument.body)).toHaveNoViolations();

    await userEvent.click(screen.getByRole('button', { name: 'Nein, danke' }));
    expect(setConsent).toHaveBeenCalledWith(false);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    act(() => promptSharepicQualityConsent());
    expect(useSharepicQualityPrompt.getState().open).toBe(false);
  });
});
