/**
 * DE-Modellkosten-Regel, clientseitig (Plan
 * docs/superpowers/plans/2026-12-15-de-modellkosten.md, Review #6639 Runde 5):
 * Der Ultra-One-Shot-Reset entscheidet über die SERVerseitig ermittelte
 * Kostenregel (`userProfileStore.modelCostRestricted`) — die frei einstellbare
 * UI-Locale darf den Reset nicht umgehen (DE-Konto mit de-AT-Oberfläche).
 */
import { beforeEach, describe, expect, it } from 'vitest';

import { useUserProfileStore } from '../stores/userProfileStore';

import { setMentionInstance } from './instanceState';
import { setMentionLocale } from './mentionables';
import { isOneShotUltraResetDue } from './modelCostClient';

describe('isOneShotUltraResetDue — Server-Boolean ist autoritativ', () => {
  beforeEach(() => {
    setMentionInstance('production');
    setMentionLocale('de-DE');
    useUserProfileStore.getState().hydrate({ modelCostRestricted: null });
  });

  it('server modelCostRestricted=true: Reset fällig auch bei de-AT-UI-Locale', () => {
    setMentionLocale('de-AT'); // Locale täuscht "nicht betroffen" vor
    useUserProfileStore.getState().hydrate({ modelCostRestricted: true });
    expect(isOneShotUltraResetDue('gruenerator-ultra', 'user')).toBe(true);
  });

  it('server modelCostRestricted=false: kein Reset trotz de-DE-Locale (BGSt/AT-Konto)', () => {
    setMentionLocale('de-DE');
    useUserProfileStore.getState().hydrate({ modelCostRestricted: false });
    expect(isOneShotUltraResetDue('gruenerator-ultra', 'user')).toBe(false);
  });

  it('ohne Serverwert (null) Fallback über die Locale-Näherung', () => {
    useUserProfileStore.getState().hydrate({ modelCostRestricted: null });
    expect(isOneShotUltraResetDue('gruenerator-ultra', 'user')).toBe(true); // de-DE
    setMentionLocale('de-AT');
    expect(isOneShotUltraResetDue('gruenerator-ultra', 'user')).toBe(false);
  });

  it('nur bei expliziter Ultra-Wahl — auto/restored oder anderes Modell nie', () => {
    useUserProfileStore.getState().hydrate({ modelCostRestricted: true });
    expect(isOneShotUltraResetDue('gruenerator-ultra', 'restored')).toBe(false);
    expect(isOneShotUltraResetDue('auto', 'user')).toBe(false);
    expect(isOneShotUltraResetDue('gruenerator-medium', 'user')).toBe(false);
  });
});
