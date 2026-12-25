import { describe, expect, it, jest } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';

import LoginScreen from '../app/(auth)/login';
import { OnboardingIntro } from '../components/onboarding/OnboardingIntro';

jest.mock('../components/auth/LoginPanel', () => ({ LoginPanel: () => null }));
jest.mock('../utils/navigation', () => ({ goBackOr: jest.fn() }));

// #6451: at the largest text sizes (iOS AX5, 310 %) headline, sign-in buttons
// and legal notices no longer fit one screen and ran into each other. The
// screen has to scroll, with the notices and "Abbrechen" inside the scroll.
describe('LoginScreen bei großer Schrift', () => {
  it('legt Inhalt, Hinweise und „Abbrechen“ in eine Scroll-Fläche', async () => {
    await render(<LoginScreen />);
    expect(screen.getByTestId('login-scroll')).toBeTruthy();
    expect(screen.getByText('Abbrechen')).toBeTruthy();
    expect(screen.getByText(/Nutzungsbedingungen/)).toBeTruthy();
    const json = JSON.stringify(screen.toJSON());
    const scrollAt = json.indexOf('"testID":"login-scroll"');
    expect(scrollAt).toBeGreaterThan(-1);
    expect(json.indexOf('Abbrechen')).toBeGreaterThan(scrollAt);
  });
});

describe('OnboardingIntro bei großer Schrift', () => {
  it('scrollt und legt die Hinweise unter den Knopf statt darüber', async () => {
    await render(<OnboardingIntro onStart={() => {}} />);
    const json = JSON.stringify(screen.toJSON());
    const scrollAt = json.indexOf('"testID":"onboarding-scroll"');
    expect(scrollAt).toBeGreaterThan(-1);
    expect(json.indexOf('Nutzungsbedingungen')).toBeGreaterThan(json.indexOf('Beginnen'));
    expect(json).not.toContain('"position":"absolute"');
  });
});
